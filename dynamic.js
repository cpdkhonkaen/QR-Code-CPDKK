'use strict';
const DynamicQR = (() => {
    const el = id => document.getElementById(id);
    const list = el('dynamic-list'), input = el('data-url'), note = el('dynamic-note');
    const base = '/rest/v1/qr_dynamic';
    const endpoint = new URL('go.html', location.href);
    const shortBase = new URL('https://cpdkk.pages.dev/');
    const legacyBase = new URL('s/',location.href);
    const shortList = el('short-list'), formShort = el('short-form'), feedback = el('short-status');
    const middle = row => row.slug ? shortBase.href + row.slug : endpoint.href + '#' + row.id;
    function randomSlug() {
        const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
        return Array.from(crypto.getRandomValues(new Uint8Array(5)), n => alphabet[n & 31]).join('');
    }
    function destination(value) {
        const url = new URL(value.trim());
        if (!['http:','https:'].includes(url.protocol) || url.username || url.password || url.href.length > 8192 ||
            url.hostname === shortBase.hostname ||
            (url.origin === endpoint.origin && [endpoint.pathname,legacyBase.pathname,legacyBase.pathname.slice(0,-1),legacyBase.pathname+'index.html'].includes(url.pathname))) throw Error();
        return url.href;
    }
    const date = v => new Date(v).toLocaleString('th-TH');
    let account, sequence = 0;
    function reset(user) {
        account = user;
        sequence++;
        list.replaceChildren();
        shortList.replaceChildren();
        formShort.reset();
        feedback.textContent = '';
        el('manage-account').hidden = !user?.admin;
        el('dynamic-new').hidden = el('dynamic-panel').hidden = !user?.token;
        if (!user) {
            applyGuestMode();
            note.textContent = '';
        }
    }
    function show(row) {
        switchTab('create');
        setDataType('url');
        input.value = middle(row);
        el('my-title').value = row.title;
        note.textContent = row.slug ? 'เปลี่ยนปลายทางได้ใน Smart Short Link' : 'พร้อมดาวน์โหลด Dynamic QR • เปลี่ยนปลายทางใน “ประวัติของฉัน”';
        el('dynamic-new').hidden = true;
        updateQR();
        input.scrollIntoView({block:'center'});
    }
    input.addEventListener('input', () => {
        note.textContent = '';
        el('dynamic-new').hidden = !account?.token;
    });
    function localTime(v) {
        if (!v) return '';
        const d = new Date(v);
        return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
    }
    async function edit(row) {
        const owner = account;
        if (!owner?.token) return;
        const form = document.createElement('form');
        form.className = 'text-left text-sm';
        function field(label, type, value, length) {
            const wrap = document.createElement('label'), box = document.createElement('input');
            wrap.textContent = label;
            box.type = type;
            box.value = value;
            box.className = 'block w-full min-w-0 border rounded-lg p-2 mt-1 mb-3';
            if (length) { box.maxLength = length; box.required = true; }
            wrap.append(box);
            form.append(wrap);
            return box;
        }
        const title = field(row?.slug ? 'ชื่อลิงก์' : 'ชื่อ QR','text',row?.title || el('my-title').value || 'QR ลิงก์',100);
        const url = field('URL ปลายทาง','url',row?.target || input.value.trim(),8192);
        const start = field('เริ่มใช้งาน (เว้นว่างเพื่อเริ่มทันที)','datetime-local',localTime(row?.starts_at));
        const end = field('สิ้นสุด (เว้นว่างหากไม่หมดอายุ)','datetime-local',localTime(row?.ends_at));
        form.onsubmit = e => e.preventDefault();
        const result = await Swal.fire({
            title:row?.slug ? 'แก้ไขลิงก์สั้น' : row ? 'แก้ไข Dynamic QR' : 'สร้าง Dynamic QR', html:form,
            confirmButtonText:row ? 'บันทึก' : 'สร้างลิงก์กลาง', confirmButtonColor:'#047857',
            showCancelButton:true,cancelButtonText:'ยกเลิก',showLoaderOnConfirm:true,
            allowOutsideClick:() => !Swal.isLoading(),
            preConfirm:async () => {
                const invalid = message => { Swal.showValidationMessage(message); return false; };
                let target;
                try { target = destination(url.value); } catch { return invalid('กรอก URL เว็บไซต์ เช่น https://example.com ที่ไม่ใช่ลิงก์กลางของระบบ'); }
                if (!title.value.trim()) return invalid('กรุณาระบุชื่อ');
                if (start.value && end.value && start.value >= end.value) return invalid('เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม');
                if (owner !== account) return invalid('กรุณาเข้าสู่ระบบใหม่');
                const body = {title:title.value.trim(),target,
                    starts_at:start.value ? new Date(start.value).toISOString() : null,
                    ends_at:end.value ? new Date(end.value).toISOString() : null};
                if (!row) body.member_id = owner.id;
                try { return await write(row,body); }
                catch { return invalid('บันทึกไม่ได้ กรุณาตรวจ URL หรือเข้าสู่ระบบใหม่'); }
            }
        });
        if (result.isConfirmed && owner === account) {
            if (row) await load(!!row.slug);
            else show(result.value);
        }
    }
    async function write(row,body) {
        const [saved] = await LogoLibrary.request(base + (row ? '?id=eq.'+row.id : ''),{
            token:account.token, method:row ? 'PATCH' : 'POST',body, headers:{Prefer:'return=representation'}
        });
        if (!saved) throw Error();
        return saved;
    }
    function render(row, owner) {
        const box = document.createElement('article');
        box.className = 'border-t py-3 flex flex-wrap gap-2 items-center';
        const info = document.createElement('div');
        info.className = 'flex-1 min-w-0';
        info.style.flexBasis = '285px';
        const heading = document.createElement('strong');
        const state = !row.active ? 'พัก' : Date.parse(row.starts_at)>Date.now() ? 'รอเริ่ม' :
            Date.parse(row.ends_at)<=Date.now() ? 'หมดอายุ' : 'เปิด';
        heading.textContent = row.title + ' · ' + state + ' · เปิดลิงก์ ' + row.scans + ' ครั้ง';
        const url = document.createElement('p');
        url.className = 'truncate text-slate-600';
        url.title = url.textContent = row.target;
        info.append(heading,url);
        if (row.slug) {
            const address = document.createElement('a');
            address.href = address.textContent = middle(row);
            address.target = '_blank';
            address.rel = 'noopener noreferrer';
            address.className = 'block break-all text-emerald-700 underline font-semibold';
            heading.after(address);
        }
        if (owner) {
            const line = document.createElement('p');
            line.className = 'text-xs text-emerald-800 break-words';
            line.textContent = 'ผู้สร้าง • ' + [owner.display_name,owner.job_title,owner.work_group].filter(Boolean).join(' · ');
            info.append(line);
        }
        if (row.starts_at || row.ends_at) {
            info.append((row.starts_at ? date(row.starts_at) : 'ทันที') + ' – ' + (row.ends_at ? date(row.ends_at) : 'ไม่หมดอายุ'));
        }
        box.append(info);
        function button(label,action) {
            const b = document.createElement('button');
            b.className = 'rounded-lg border px-2 py-1 text-emerald-800';
            b.textContent = label;
            b.onclick = async () => {
                b.disabled = true;
                try { await action(); }
                catch { Swal.fire('ทำรายการไม่ได้ กรุณาโหลดใหม่'); }
                finally { b.disabled = false; }
            };
            box.append(b);
        }
        async function copy(value) {
            try { await navigator.clipboard.writeText(value); Toast.fire({title:'คัดลอกแล้ว',icon:'success'}); }
            catch { prompt('คัดลอก URL',value); }
        }
        button('สร้างภาพ',()=>show(row));
        button(row.slug ? 'คัดลอกลิงก์สั้น' : 'คัดลอกลิงก์กลาง',()=>copy(middle(row)));
        button('คัดลอกปลายทาง',()=>copy(row.target));
        button('แก้ไข',()=>edit(row));
        button(row.active ? 'พัก' : 'เปิดใช้',async () => {
            if (!confirm((row.active ? 'พักลิงก์ ' : 'เปิดลิงก์ ') + row.title + '?')) return;
            await write(row,{active:!row.active});
            await load(!!row.slug);
        });
        button('สถิติ / ประวัติ',() => {
            const log = document.createElement('div');
            log.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;text-align:left;font-size:14px';
            log.textContent = 'จำนวนเปิดลิงก์รายวัน (เวลาไทย)\n' +
                (Object.keys(row.daily).sort().reverse().map(day=>day+' · '+row.daily[day]+' ครั้ง').join('\n') || 'ยังไม่มี') +
                '\n\nประวัติการเปลี่ยนปลายทาง\n' + (row.edits.map(e=>date(e.at)+'\n'+e.from+' → '+e.to).join('\n\n') || 'ยังไม่มี');
            return Swal.fire({titleText:row.title,html:log,confirmButtonText:'ปิด'});
        });
        (row.slug ? shortList : list).append(box);
    }
    async function load(short = false) {
        if (!account?.token) return;
        const panel = short ? shortList : list;
        const version = ++sequence;
        panel.textContent = 'กำลังโหลด…';
        try {
            const rows = await LogoLibrary.request(base+'?select=*'+(account.admin ? ',owner:qr_members(display_name,job_title,work_group)' : '')+'&slug='+(short?'not.is.null':'is.null')+'&order=created_at.desc',{token:account.token});
            if (version !== sequence) return;
            panel.textContent = rows.length ? (account.admin ? 'ผู้ดูแลเห็นรายการของทุกบัญชี' : '') : short ? 'ยังไม่มีลิงก์สั้น' : 'ยังไม่มี Dynamic QR';
            rows.forEach(row => render(row,row.owner));
        } catch { if (version === sequence) panel.textContent = 'โหลดไม่ได้ กรุณาเข้าสู่ระบบใหม่'; }
    }
    el('nav-short').onclick = () => { if (account?.token) { switchTab('short'); load(true); } };
    el('short-refresh').onclick = () => load(true);
    formShort.onsubmit = async event => {
        event.preventDefault();
        const owner = account, submit = formShort.querySelector('button');
        if (!owner?.token || submit.disabled) return;
        feedback.className = 'text-sm break-all text-red-700';
        let target;
        try { target = destination(el('short-url').value); }
        catch { feedback.textContent = 'กรอก URL เว็บไซต์ http หรือ https ที่ไม่ใช่ลิงก์กลางของระบบ'; return; }
        const custom = el('short-slug').value.trim().toLowerCase();
        let slug = custom || randomSlug();
        if (!/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(slug)) {
            feedback.textContent = 'ใช้ a–z และ 0–9 รวม 3–32 ตัว ใส่ขีดกลางได้เฉพาะระหว่างตัวอักษรหรือตัวเลข';
            return;
        }
        submit.disabled = true;
        feedback.textContent = '';
        try {
            let saved;
            for (let attempt = 0; owner === account; attempt++) {
                try {
                    saved = await write(null,{member_id:owner.id,slug,title:slug,target});
                    break;
                } catch (error) {
                    if (custom || error.status !== 409 || attempt >= 3) throw error;
                    slug = randomSlug();
                }
            }
            if (owner !== account) return;
            formShort.reset();
            feedback.className = 'text-sm break-all text-emerald-800 font-semibold';
            feedback.textContent = 'สร้างลิงก์แล้ว • ' + middle(saved);
            await load(true);
        } catch (err) {
            if (owner === account) feedback.textContent = err.status === 409 ? 'ชื่อย่อนี้มีผู้ใช้แล้ว กรุณาเลือกชื่อใหม่' : 'สร้างลิงก์ไม่ได้ กรุณาตรวจสอบ URL และการเข้าสู่ระบบ';
        } finally { submit.disabled = false; }
    };
    el('dynamic-new').onclick = () => edit();
    el('dynamic-refresh').onclick = () => load();
    return {reset,load};
})();
