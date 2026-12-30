'use strict';

const el = id => document.getElementById(id);
const { request, bucket, objects, catalog, imageUrl } = LogoLibrary;
const embedded = window.parent !== window && new URLSearchParams(location.search).has('panel');
const unified = embedded && new URLSearchParams(location.search).has('login');
function compact(enabled) {
    if (!unified) return;
    document.body.classList.toggle('compact', enabled);
    parent.postMessage(enabled ? 'login-panel' : 'manager-panel', location.origin);
}
if (embedded) {
    const closePanel = async () => {
        if (pending || !canDiscard()) return;
        if (token && !shared) await run(signOut);
        parent.postMessage('close-logo-manager', location.origin);
    };
    window.addEventListener('message', event => {
        if (event.source === parent && event.origin === location.origin && event.data === 'request-close') closePanel();
    });
    el('close-panel').hidden = unified;
    el('close-panel').onclick = closePanel;
    document.querySelectorAll('a[href="./"]').forEach(link => {
        link.onclick = event => { event.preventDefault(); closePanel(); };
    });
}
let token, revision, files = [], original = [], pending = false, timer, drag;
el('remember-label').hidden = !unified;
if (unified) {
    el('login-title').textContent = 'เข้าสู่ระบบ';
    compact(true);
    if (window.matchMedia('(pointer:fine)').matches) el('email').focus({preventScroll:true});
}
const copy = data => data.map(file => ({ ...file }));
const changed = () => files.some((file, i) =>
    file.name !== original[i]?.name || file.label !== original[i]?.label) || files.length !== original.length;

function notify(text, error = false) {
    clearTimeout(timer);
    el('message').textContent = text;
    el('message').classList.toggle('error', error);
    timer = setTimeout(() => el('message').textContent = '', error ? 7000 : 3000);
}

function controls() {
    const dirty = changed();
    el('reset').disabled = !dirty;
    el('unsaved').hidden = !dirty;
    el('save').disabled = !dirty;
    el('add').querySelector('button').disabled = !revision || dirty;
    for (const button of document.querySelectorAll('.remove')) button.disabled = dirty;
}

function clearUpload() {
    if (el('preview').src) URL.revokeObjectURL(el('preview').src);
    el('preview').removeAttribute('src');
    el('preview').hidden = true;
    el('choose').textContent = '＋ เลือกรูปภาพ';
    el('add').reset();
}

async function signOut() {
    Members.clear();
    const old = token;
    token = revision = null;
    files = original = [];
    el('list').replaceChildren();
    clearUpload();
    el('setup').reset();
    el('setup').hidden = el('manager').hidden = el('logout').hidden = true;
    el('login').hidden = false;
    compact(true);
    el('password').value = '';
    if (old && !shared) await request('/auth/v1/logout?scope=local', { method:'POST', token:old }).catch(() => {});
}

async function run(action) {
    if (pending) return;
    pending = true;
    el('login').inert = el('setup').inert = el('manager').inert = el('logout').disabled = true;
    notify('กำลังดำเนินการ…');
    try {
        await action();
    } catch (error) {
        if (error.status === 401) {
            await signOut();
            notify('เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง', true);
        } else {
            notify(error.detail || 'ทำรายการไม่สำเร็จ กรุณาตรวจการเชื่อมต่อแล้วโหลดรายการใหม่', true);
        }
    } finally {
        el('login').inert = el('setup').inert = el('manager').inert = el('logout').disabled = pending = false;
        controls();
    }
}

function fail(detail) { throw Object.assign(new Error(detail), { detail }); }

async function refresh() {
    const data = await LogoLibrary.load(true);
    files = data.files;
    revision = data.revision;
    original = copy(files);
    render();
}

async function authorize(accessToken) {
    if (!accessToken) fail('กรุณาเข้าสู่ระบบใหม่');
    const allowed = await request('/rest/v1/rpc/can_manage_qr_logos', {
        method:'POST', token:accessToken, body:{}
    });
    if (allowed !== true) fail('บัญชีนี้ไม่มีสิทธิ์จัดการโลโก้');
    token = accessToken;
    managerId = await enroll(token);
}

async function showManager() {
    el('login').hidden = el('setup').hidden = true;
    el('manager').hidden = false;
    el('logout').hidden = shared;
    compact(false);
    Members.open();
    try {
        await refresh();
        notify('เข้าสู่ระบบแล้ว');
    } catch (error) {
        if (error.status === 401) throw error;
        notify('โหลดโลโก้ไม่ได้ กรุณากดโหลดใหม่ ยังจัดการผู้ใช้และรหัสผ่านได้',true);
    }
}

let shared = false, managerId;
el('admin-short').onclick = () => {
    if (pending || !token) return;
    if (embedded && shared) {
        if (canDiscard()) parent.postMessage('open-short-links', location.origin);
    } else {
        window.open('./?view=short', '_blank', 'noopener');
    }
};
if (embedded && !unified) {
    window.addEventListener('message', e => {
        if (e.origin !== location.origin || e.source !== parent || e.data?.type !== 'manage-session') return;
        run(async () => {
            await authorize(e.data.token);
            shared = true;
            await showManager();
        });
    });
    parent.postMessage('manage-ready', location.origin);
}

// Both production hosts share the verified callback already allowed in Supabase.
const production = ['cpdkk-smart-tools.pages.dev','cpdkhonkaen.github.io'].includes(location.hostname);
const callback = production ? 'https://cpdkhonkaen.github.io/QR-Code-CPDKK/manage.html' : new URL('manage.html',location.href).href;
const redirect = '?redirect_to=' + encodeURIComponent(callback);
const memberLogin = production ? 'https://cpdkk-smart-tools.pages.dev/?view=login' : './?view=login';
el('member-entry').hidden = embedded;
el('member-entry').href = memberLogin;
const emailField = el('email');
function cleanEmail(value) {
    // Strip copy/paste formatting without rewriting the mailbox or its dots.
    const address = value.replace(/[\u00ad\u034f\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufe00-\ufe0f]/g, '')
        .trim().replace(/\s*@\s*/g, '@');
    // Thai combining marks can be left behind when switching keyboards.
    const plain = address.replace(/[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/g, '');
    return /^[\x20-\x7e]*$/.test(plain) ? plain : address;
}

const nameRequest = body => request('/functions/v1/qr-name-login',{method:'POST',body});
const cleanName = value => value.trim().replace(/\s+/g,' ');
function prepareEmail() {
    const isName = el('profile').hidden && !emailField.value.includes('@');
    const value = isName ? cleanName(emailField.value) : cleanEmail(emailField.value).toLowerCase();
    if (value !== emailField.value) emailField.value = value;
    emailField.setCustomValidity('');
    if (!value) emailField.setCustomValidity(isName ? 'กรุณากรอกชื่อ–นามสกุลหรืออีเมล' : 'กรุณากรอกอีเมล');
    else if (isName && value.length > 80) emailField.setCustomValidity('ชื่อยาวเกิน 80 ตัวอักษร กรุณาใช้อีเมล');
    else if (emailField.validity.typeMismatch) {
        const bad = value.match(/[^\x21-\x7e]/u);
        emailField.setCustomValidity(bad
            ? 'พบช่องว่างหรืออักขระที่ใช้ไม่ได้ในอีเมล ตำแหน่งที่ ' + (bad.index + 1)
            : 'กรุณาตรวจรูปแบบอีเมล เช่น name@example.com');
    }
}
emailField.addEventListener('input', () => emailField.setCustomValidity(''));
emailField.addEventListener('blur', prepareEmail);
// Run cleanup before the browser's validation, including Enter and autofill.
el('login').noValidate = true;

const profileFields = [...el('profile').querySelectorAll('input')];
const togglePassword = el('toggle-password');
function revealPassword(visible) {
    el('password').type = visible ? 'text' : 'password';
    togglePassword.title = visible ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน';
    togglePassword.setAttribute('aria-label',togglePassword.title);
}
togglePassword.onclick = () => revealPassword(el('password').type === 'password');
document.addEventListener('visibilitychange', () => {
    if (document.hidden) revealPassword(false);
});
function registration(enabled) {
    revealPassword(false);
    el('profile').hidden = !enabled;
    document.body.classList.toggle('registering',enabled);
    el('identity-label').textContent = enabled ? 'อีเมล (ใช้กู้รหัสผ่าน)' : 'ชื่อ–นามสกุล หรืออีเมล';
    emailField.setCustomValidity('');
    if (enabled && !emailField.value.includes('@')) {
        el('qr_name').value = cleanName(emailField.value);
        emailField.value = '';
    }
    emailField.type = emailField.inputMode = enabled ? 'email' : 'text';
    for (const field of profileFields) field.disabled = !enabled;
    el('remember-label').hidden = enabled || !unified;
    el('recover').hidden = enabled;
    el('signup').textContent = enabled ? 'กลับไปเข้าสู่ระบบ' : 'สมัครสมาชิก';
    el('login-title').textContent = enabled ? 'สมัครสมาชิก' : unified ? 'เข้าสู่ระบบ' : 'เข้าสู่ระบบผู้ดูแล';
    el('login-submit').textContent = enabled ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ';
    el('password').value = '';
    el('password').autocomplete = enabled ? 'new-password' : 'current-password';
    el('password').minLength = enabled ? 8 : 0;
    el('password').placeholder = enabled ? 'อย่างน้อย 8 ตัวอักษร' : '';
    el('advice').textContent = enabled ? 'ชื่อ–นามสกุลและอีเมลต้องไม่ซ้ำกับบัญชีที่มีอยู่' : 'เข้าสู่ระบบด้วยชื่อ–นามสกุลปัจจุบันหรืออีเมลที่สมัครไว้';
    if (unified) window.scrollTo(0,0);
    el(enabled ? 'qr_name' : 'email').focus({preventScroll:true});
}
el('signup').onclick = () => {
    if (!unified) return location.assign(memberLogin.replace('view=login','view=signup'));
    registration(el('profile').hidden);
};
if (unified && new URLSearchParams(location.search).has('signup')) registration(true);
el('recover').onclick = () => sendEmail('recover');
function sendEmail(action) {
    prepareEmail();
    if (action === 'recover' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailField.value)) {
        emailField.focus();
        emailField.select();
        return notify('กรอกอีเมลที่ใช้สมัคร แล้วกด “ลืมรหัสผ่าน” อีกครั้ง',true);
    }
    if (!emailField.reportValidity()) return;
    const email = el('email').value.trim(), password = el('password').value;
    const signup = action === 'signup';
    const data = {};
    if (signup) for (const field of profileFields) {
        if (!field.value.trim()) {
            field.focus();
            return notify('กรุณากรอกชื่อ ตำแหน่ง และกลุ่มงานให้ครบ', true);
        }
        data[field.id] = field.value.trim();
    }
    if (signup) {
        data.qr_name = cleanName(data.qr_name);
        if (data.qr_name.includes('@')) return notify('กรุณาใส่ชื่อ–นามสกุลโดยไม่ใช้เครื่องหมาย @',true);
        if (password.length < 8) return notify('กรอกรหัสผ่านอย่างน้อย 8 ตัวอักษรเพื่อสมัคร',true);
    }
    if (!signup && !confirm('ส่งลิงก์ตั้งรหัสผ่านไปที่ ' + email + '?')) return;
    run(async () => {
        let result;
        if (signup) {
            const match = await nameRequest({name:data.qr_name,check:true}).catch(()=>null);
            if (match?.taken === true) fail('ชื่อนี้มีผู้ใช้แล้ว หากเป็นบัญชีของคุณ ให้เข้าสู่ระบบหรือลืมรหัสผ่าน');
            if (match?.taken !== false) fail('ตรวจชื่อไม่ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง');
        }
        try {
            result = await request('/auth/v1/' + action + redirect, {method:'POST', body:signup ? {email,password,data} : {email}});
        } catch (error) {
            if (error.status===429) fail('ทำรายการบ่อยเกินไป กรุณารอสักครู่แล้วลองอีกครั้ง');
            if (signup && ['user_already_exists','email_exists'].includes(error.code))
                fail('อีเมลนี้สมัครแล้ว กรุณาเข้าสู่ระบบหรือกดลืมรหัสผ่าน');
            if (signup) fail('สมัครไม่สำเร็จ กรุณาตรวจอีเมลและรหัสผ่านแล้วลองอีกครั้ง');
            fail('ส่งอีเมลไม่ได้ กรุณาตรวจอีเมล หรือติดต่อผู้ดูแลเพื่อตรวจ SMTP');
        }
        el('password').value = '';
        if (signup) {
            registration(false);
            if (result?.access_token) return completeSignIn(result);
        }
        el('advice').textContent = signup ? 'เปิดลิงก์ยืนยันในอีเมล แล้วเข้าสู่ระบบได้ทันที' : 'ตรวจกล่องจดหมายเพื่อเปิดลิงก์ตั้งรหัสผ่าน';
        notify('');
    });
}
const enroll = access => request('/rest/v1/rpc/qr_enroll',{method:'POST',token:access,body:{}});

function linkHelp(detail) {
    el('login').hidden = el('setup').hidden = true;
    el('link-detail').textContent = detail;
    el('link-signin').href = memberLogin;
    el('link-help').hidden = false;
    notify('');
}
async function requestLink(action) {
    const input = el('link-email'), status = el('link-status');
    input.value = cleanEmail(input.value);
    if (!input.reportValidity()) return;
    const email = input.value, resend = action === 'resend';
    if (!confirm((resend ? 'ส่งอีเมลยืนยันไปที่ ' : 'ส่งลิงก์ตั้งรหัสผ่านไปที่ ') + email + '?')) return;
    el('link-resend').disabled = el('link-recover').disabled = true;
    status.textContent = 'กำลังขอลิงก์ใหม่…';
    try {
        await request('/auth/v1/' + action + redirect, {
            method:'POST', body:resend ? {email,type:'signup'} : {email}
        });
        status.textContent = (resend ? 'หากบัญชียังไม่ได้ยืนยันอีเมล ระบบจะส่งลิงก์ยืนยันให้' : 'หากมีบัญชีนี้ ระบบจะส่งลิงก์ตั้งรหัสผ่านให้') +
            ' โปรดเปิดอีเมลฉบับล่าสุดและตรวจโฟลเดอร์สแปม';
    } catch (error) {
        status.textContent = error.status === 429 ? 'กรุณารอสักครู่ก่อนขอลิงก์อีกครั้ง' : 'ขอลิงก์ไม่ได้ กรุณาลองใหม่หรือติดต่อผู้ดูแล';
    } finally {
        el('link-resend').disabled = el('link-recover').disabled = false;
    }
}
el('link-resend').onclick = () => requestLink('resend');
el('link-recover').onclick = () => requestLink('recover');

// Supabase returns the one-time email link session in the URL fragment.
// Remove it before rendering the form. Never save it in browser storage.
function handleEmailLink() {
    if (embedded) return;
    const fragment = new URLSearchParams(location.hash.slice(1));
    const query = new URLSearchParams(location.search);
    const accessToken = fragment.get('access_token');
    const errorCode = fragment.get('error_code') || query.get('error_code');
    const failed = errorCode || fragment.has('error') || query.has('error');
    if (!accessToken && !failed && !fragment.has('type')) return;
    history.replaceState(null, '', location.pathname);
    if (failed || !accessToken) {
        return linkHelp(errorCode === 'otp_expired' ?
            'ลิงก์อาจหมดอายุหรือถูกเปิดไปแล้ว หากยังไม่ได้ยืนยัน ให้ขอลิงก์ใหม่ด้านล่าง' :
            'กรุณาเปิดลิงก์จากอีเมลฉบับล่าสุด หรือขอลิงก์ใหม่ด้านล่าง');
    }
    el('login').hidden = true;
    run(async () => {
        try {
            if (fragment.get('type') === 'signup') {
                await enroll(accessToken);
                location.replace(memberLogin);
                return;
            }
            if (fragment.get('type') !== 'recovery') return linkHelp('กรุณาเปิดลิงก์จากอีเมลฉบับล่าสุด');
            token = accessToken;
        } catch {
            return linkHelp('โหลดข้อมูลสมาชิกไม่ได้ ลองเข้าสู่ระบบอีกครั้ง หากยังพบปัญหาให้ติดต่อผู้ดูแล');
        }
        el('login').hidden = true;
        el('setup').hidden = el('logout').hidden = false;
        notify('ยืนยันบัญชีแล้ว กรุณาตั้งรหัสผ่านใหม่');
    });
}

el('admin-password').onsubmit = event => {
    event.preventDefault();
    run(async () => {
        if (!token || el('manager').hidden) fail('กรุณาเข้าสู่ระบบใหม่');
        const current_password = el('admin-current').value;
        const password = el('admin-new').value;
        if (password !== el('admin-repeat').value) fail('รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน');
        if (password === current_password) fail('กรุณาใช้รหัสผ่านใหม่ที่ต่างจากรหัสเดิม');
        try {
            await request('/auth/v1/user',{method:'PUT',token,body:{current_password,password}});
            notify('เปลี่ยนรหัสผ่าน Admin แล้ว');
        } catch (error) {
            if (error.status === 401) throw error;
            fail('เปลี่ยนรหัสผ่านไม่ได้ ตรวจรหัสเดิมและใช้รหัสใหม่ที่เดายาก หรือลองเข้าสู่ระบบอีกครั้ง');
        } finally {
            el('admin-password').reset();
        }
    });
};

el('setup').onsubmit = event => {
    event.preventDefault();
    run(async () => {
        const password = el('new-password').value;
        if (password.length < 8) fail('ใช้รหัสผ่านอย่างน้อย 8 ตัวอักษร');
        if (password !== el('repeat-password').value) fail('รหัสผ่านทั้งสองช่องไม่ตรงกัน');
        try {
            await request('/auth/v1/user', { method:'PUT', token, body:{ password } });
        } catch (error) {
            if ([400,422].includes(error.status)) fail('กรุณาใช้รหัสผ่านใหม่ที่เดายากและไม่ซ้ำรหัสเดิม');
            throw error;
        } finally {
            el('setup').reset();
        }
        await signOut();
        if (!embedded) location.replace(memberLogin);
        else notify('ตั้งรหัสผ่านแล้ว กรุณาเข้าสู่ระบบอีกครั้ง');
    });
};

el('login').onsubmit = event => {
    event.preventDefault();
    revealPassword(false);
    prepareEmail();
    if (!event.currentTarget.reportValidity()) return;
    if (!el('profile').hidden) return sendEmail('signup');
    run(async () => {
        const email = el('email').value.trim(), password = el('password').value;
        el('password').value = '';
        let session;
        try {
            session = email.includes('@')
                ? await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}})
                : await nameRequest({name:email,password});
        } catch (error) {
            if (error.code==='email_not_confirmed') fail('กรุณากดลิงก์ยืนยันในอีเมลก่อนเข้าสู่ระบบ ตรวจโฟลเดอร์สแปมด้วย');
            if (error.status===429) fail('ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่แล้วลองอีกครั้ง');
            if (error.code==='invalid_credentials' || error.status===400) fail('ชื่อ อีเมล หรือรหัสผ่านไม่ถูกต้อง ลองใช้อีเมลที่สมัครไว้ หรือกด “ลืมรหัสผ่าน”');
            if (!email.includes('@')) fail('เข้าสู่ระบบด้วยชื่อไม่ได้ในขณะนี้ กรุณาลองใช้อีเมล');
            if (error.code==='user_banned') fail('บัญชีถูกระงับ กรุณาติดต่อผู้ดูแล');
            fail('ติดต่อระบบเข้าสู่ระบบไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง');
        }
        return completeSignIn(session);
    });
};
async function completeSignIn(session) {
    const access = session.access_token;
    if (!unified) {
        await authorize(access);
        return showManager();
    }
    let account;
    try { account = await QrSession.profile(access); }
    catch { fail('ยืนยันรหัสผ่านแล้ว แต่โหลดข้อมูลสมาชิกไม่ได้ กรุณาลองอีกครั้งหรือติดต่อผู้ดูแล'); }
    if (!account) {
        el('advice').textContent = 'บัญชีนี้ถูกระงับ กรุณาติดต่อผู้ดูแล';
        return notify('');
    }
    account.remember = el('remember').checked;
    account.refresh = session.refresh_token;
    parent.postMessage({type:'member-session',account},location.origin);
}
handleEmailLink();

const canDiscard = () => !changed() || confirm('ทิ้งชื่อและลำดับที่ยังไม่ได้บันทึกหรือไม่?');
el('logout').onclick = () => {
    if (canDiscard()) run(async () => { await signOut(); notify('ออกจากระบบแล้ว'); });
};
el('reload').onclick = () => {
    if (canDiscard()) run(async () => { await refresh(); notify('โหลดรายการล่าสุดแล้ว'); });
};
window.addEventListener('beforeunload', event => {
    if (changed() || pending) { event.preventDefault(); event.returnValue = true; }
});
el('reset').onclick = () => { files = copy(original); render(); };

function move(from, to) {
    const [file] = files.splice(from, 1);
    files.splice(to, 0, file);
}

function render() {
    const list = el('list');
    list.replaceChildren();
    el('count').textContent = files.length;
    files.forEach((file, index) => {
        const li = el('row').content.firstElementChild.cloneNode(true);
        const img = li.querySelector('img');
        const detail = li.querySelector('.logo-detail small');
        img.onload = async () => {
            let bytes = file.metadata?.size ?? file.size;
            const dimensions = img.naturalWidth + ' × ' + img.naturalHeight + ' px';
            detail.textContent = dimensions;
            if (!bytes) {
                try {
                    const res = await fetch(img.src);
                    if (res.ok) bytes = file.size = (await res.blob()).size;
                } catch { return; }
            }
            if (bytes) {
                detail.textContent += ' · ' + (bytes >= 1e6 ? (bytes/1e6).toFixed(2)+' MB' : (bytes/1000).toFixed(1)+' KB');
                detail.title = Number(bytes).toLocaleString('en-US') + ' ไบต์';
            }
        };
        img.onerror = () => { detail.textContent = 'อ่านขนาดรูปไม่ได้'; };
        img.src = imageUrl(file);
        li.querySelector('.position').textContent = index + 1;
        const name = li.querySelector('input');
        name.value = file.label;
        name.setAttribute('aria-label', 'ชื่อโลโก้ลำดับที่ ' + (index + 1));
        name.oninput = () => { file.label = name.value; controls(); };
        for (const button of li.querySelectorAll('[data-step]')) {
            const to = index + Number(button.dataset.step);
            button.disabled = to < 0 || to >= files.length;
            button.setAttribute('aria-label', button.title + ' ลำดับที่ ' + (index + 1));
            button.onclick = () => {
                move(index, to);
                render();
                const row = list.children[to];
                const next = row.querySelector('[data-step="' + button.dataset.step + '"]');
                (next.disabled ? row.querySelector('input') : next).focus({ preventScroll:true });
                row.scrollIntoView({ block:'center' });
            };
        }
        li.querySelector('.remove').onclick = () => confirmDelete(file);
        li.querySelector('.handle').onpointerdown = event => {
            if (event.button !== 0 || drag) return;
            event.preventDefault();
            el('list').setPointerCapture(event.pointerId);
            drag = { li, index, to:index, pointer:event.pointerId };
            li.classList.add('dragging');
        };
        list.append(li);
    });
    controls();
}

el('list').onpointermove = event => {
    if (!drag || event.pointerId !== drag.pointer) return;
    if (event.clientY < 65) window.scrollBy(0, -18);
    if (event.clientY > innerHeight - 92) window.scrollBy(0, 18);
    const list = el('list');
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest('li');
    if (!row || row === drag.li || row.parentNode !== list) return;
    const to = Array.from(list.children).indexOf(row);
    list.insertBefore(drag.li, to > drag.to ? row.nextSibling : row);
    drag.to = to;
    Array.from(list.children).forEach((li, i) => li.querySelector('.position').textContent = i + 1);
};
window.addEventListener('pointerup', event => {
    if (!drag || event.pointerId !== drag.pointer) return;
    move(drag.index, drag.to);
    drag = null;
    render();
});
window.addEventListener('pointercancel', () => { if (drag) { drag = null; render(); } });

function validNames() {
    return files.every(file => file.label.trim() && file.label.trim().length <= 40);
}

async function save() {
    const items = files.map(file => ({ name:file.name, label:file.label.trim() }));
    const next = crypto.randomUUID();
    const rows = await request(catalog + '&revision=eq.' + revision + '&select=revision', {
        method:'PATCH', token, headers:{ Prefer:'return=representation' },
        body:{ revision:next, items }
    });
    if (rows[0]?.revision !== next) fail('รายการมีการเปลี่ยนแปลงจากที่อื่น กรุณาโหลดใหม่ก่อนแก้ไข');
    revision = next;
    files.forEach((file, i) => file.label = items[i].label);
    original = copy(files);
    render();
    if ('BroadcastChannel' in window) {
        const channel = new BroadcastChannel('qr-brand-logos');
        channel.postMessage('updated');
        channel.close();
    }
}

el('save').onclick = () => run(async () => {
    if (!validNames()) fail('กรุณาใส่ชื่อทุกโลโก้ ความยาวไม่เกิน 40 ตัวอักษร');
    await save();
    notify('บันทึกชื่อและลำดับแล้ว');
});

const extensions = { 'image/png':'png', 'image/jpeg':'jpg', 'image/webp':'webp' };
el('file').onchange = () => {
    const file = el('file').files[0];
    if (!file) return clearUpload();
    if (!extensions[file.type] || file.size > 5 * 1024 * 1024) {
        clearUpload();
        return notify('เลือกรูป JPG, PNG หรือ WebP ขนาดไม่เกิน 5 MB', true);
    }
    const preview = el('preview');
    if (preview.src) URL.revokeObjectURL(preview.src);
    preview.src = URL.createObjectURL(file);
    preview.hidden = false;
    el('choose').textContent = 'เปลี่ยนรูป';
    el('name').value = file.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').slice(0, 40);
};

async function checkRevision() {
    const [row] = await request(catalog + '&select=revision');
    if (revision !== row?.revision) fail('รายการเปลี่ยนไปแล้ว กรุณาโหลดใหม่ก่อนทำรายการ');
}

el('add').onsubmit = event => {
    event.preventDefault();
    if (changed() || !revision) return;
    run(async () => {
        const file = el('file').files[0];
        const label = el('name').value.trim();
        if (!label) fail('กรุณาใส่ชื่อโลโก้');
        try { await el('preview').decode(); }
        catch { fail('เปิดรูปนี้ไม่ได้ กรุณาเลือกไฟล์ภาพใหม่'); }
        await checkRevision();
        const slug = label.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Logo';
        const name = Date.now() + '-' + slug + '.' + extensions[file.type];
        const result = await request(objects + '/' + bucket + '/' + name, {
            method:'POST', token, body:file, headers:{ 'x-upsert':'false' }
        });
        files.push({ name, label, size:file.size, id:result.Id || name });
        clearUpload();
        render();
        try { await save(); }
        catch { fail('อัปโหลดรูปแล้ว แต่ยังบันทึกชื่อไม่ได้ กรุณาลองบันทึกอีกครั้งหรือโหลดใหม่'); }
        notify('เพิ่มโลโก้แล้ว');
    });
};

function confirmDelete(file) {
    if (changed()) return;
    const dialog = el('confirm');
    el('deleting').src = imageUrl(file);
    el('delete-name').textContent = file.label;
    dialog.returnValue = 'cancel';
    dialog.onclose = () => {
        if (dialog.returnValue !== 'remove') return;
        run(async () => {
            await checkRevision();
            const deleted = await request(objects + '/' + bucket, {
                method:'DELETE', token, body:{ prefixes:[file.name] }
            });
            if (!deleted.some(row => row.name === file.name)) fail('ไม่พบไฟล์ที่ลบ กรุณาโหลดรายการใหม่');
            files = files.filter(item => item !== file);
            render();
            try { await save(); }
            catch { fail('ลบรูปแล้ว แต่ยังบันทึกลำดับไม่ได้ กรุณาโหลดใหม่'); }
            notify('ลบโลโก้แล้ว');
        });
    };
    dialog.showModal();
}
