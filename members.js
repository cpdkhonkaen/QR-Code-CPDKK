'use strict';

const Members = (() => {
    const api = '/rest/v1/qr_members?select=id,display_name,active,created_at';
    const dialog = el('member-editor'), input = el('member-value');
    const pin = el('member-code'), errorBox = el('member-error');
    pin.oninput = () => { errorBox.textContent = ''; };
    el('random-code').onclick = () => {
        pin.value = randomCode(Number(el('code-size').value));
        errorBox.textContent = '';
        pin.focus();
    };
    const list = el('member-list'), search = el('member-search'), filter = el('member-filter');
    let rows = [];

    function tab(users) {
        el('users-page').hidden = !users;
        el('logo-page').hidden = users;
        el('users-tab').setAttribute('aria-pressed', String(users));
        el('logos-tab').setAttribute('aria-pressed', String(!users));
    }

    function show(action, row) {
        const name = row?.display_name;
        const edit = action === 'เพิ่มผู้ใช้' || action === 'แก้ชื่อ';
        el('member-heading').textContent = action;
        el('member-help').textContent = edit ? 'ระบุชื่อผู้ใช้ไม่เกิน 80 ตัวอักษร' :
            name + (action === 'ออกรหัสใหม่' ? ' • รหัสเดิมจะใช้ไม่ได้ทันที' : ' • ประวัติเดิมจะยังอยู่');
        input.value = edit ? name || '' : '';
        input.readOnly = false;
        input.hidden = !edit;
        const issue = !row || action === 'ออกรหัสใหม่';
        el('code-options').hidden = !issue;
        pin.value = errorBox.textContent = '';
        el('code-size').value = '5';
        el('member-close').textContent = 'ยกเลิก';
        const ok = el('member-ok');
        ok.textContent = edit ? 'บันทึก' : 'ยืนยัน';
        ok.onclick = () => {
            if (edit && !input.value.trim()) return input.focus();
            const code = issue ? pin.value.trim() : '';
            if (issue && !/^[0-9]{5,12}$/.test(code)) {
                errorBox.textContent = 'กรอกตัวเลข 5–12 หลัก หรือกดสุ่มรหัส';
                return pin.focus();
            }
            const body = edit ? {display_name:input.value.trim()} :
                action === 'ออกรหัสใหม่' ? {} : {active:!row.active};
            dialog.close();
            return run(async () => {
                try {
                    await save(row, body, code);
                } catch (error) {
                    if (!issue || error.status !== 409) throw error;
                    notify('');
                    show(action, row);
                    if (edit) input.value = body.display_name;
                    errorBox.textContent = 'รหัสนี้มีผู้ใช้แล้ว กรุณากำหนดรหัสอื่น';
                    pin.focus();
                }
            });
        };
        dialog.showModal();
        if (edit) input.focus();
        else if (issue) pin.focus();
    }

    function reveal(code, name) {
        pin.value = '';
        el('code-options').hidden = true;
        el('member-heading').textContent = 'รหัสเข้าใช้ของ ' + name;
        el('member-help').textContent = 'แสดงครั้งนี้เท่านั้น ส่งให้เจ้าของบัญชีเป็นการส่วนตัว ผู้ที่มีรหัสนี้สามารถเปิดประวัติได้';
        input.hidden = false;
        input.readOnly = true;
        input.value = code;
        el('member-close').textContent = 'ปิด';
        const ok = el('member-ok');
        ok.textContent = 'คัดลอกรหัส';
        ok.onclick = async () => {
            input.select();
            try {
                await navigator.clipboard.writeText(input.value);
                ok.textContent = 'คัดลอกแล้ว';
            } catch { ok.textContent = 'กรุณาคัดลอกเอง'; }
        };
        dialog.showModal();
    }

    function randomCode(size) {
        let value = '';
        while (value.length < size) {
            for (const n of crypto.getRandomValues(new Uint8Array(size))) {
                if (n < 250) value += String(n % 10);
                if (value.length === size) break;
            }
        }
        return value;
    }

    async function save(row, body, code) {
        if (code) {
            const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
            body.key_hash = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
        }
        const [saved] = await request(api + (row ? '&id=eq.' + row.id : ''), {
            token, body, method:row ? 'PATCH' : 'POST', headers:{Prefer:'return=representation'}
        });
        if (!saved) fail('ไม่พบผู้ใช้ กรุณาโหลดใหม่');
        if (row) Object.assign(row, saved);
        else rows.unshift(saved);
        search.value = filter.value = '';
        draw();
        notify('บันทึกแล้ว');
        if (code) reveal(code, saved.display_name);
    }

    function draw() {
        list.replaceChildren();
        const visible = rows.filter(r => r.display_name.toLowerCase().includes(search.value.trim().toLowerCase())
            && (!filter.value || r.active === (filter.value === 'active')));
        el('member-count').textContent = 'แสดง ' + visible.length + ' จาก ' + rows.length + ' บัญชี';
        for (const row of visible) {
            const item = document.createElement('div');
            item.className = 'member-row';
            item.innerHTML = '<div class="identity"><strong></strong><small></small></div><span></span><div class="actions-row"></div>';
            item.querySelector('strong').textContent = row.display_name;
            item.querySelector('small').textContent = 'เพิ่มเมื่อ ' + new Date(row.created_at).toLocaleDateString('th-TH');
            const status = item.querySelector('span');
            status.className = row.active ? 'status' : 'status inactive';
            status.textContent = row.active ? 'เปิดใช้งาน' : 'ระงับแล้ว';
            for (const label of ['แก้ชื่อ','ออกรหัสใหม่',row.active ? 'ระงับ' : 'เปิดใช้งาน']) {
                const button = document.createElement('button');
                button.textContent = label;
                button.onclick = () => show(label, row);
                item.lastChild.append(button);
            }
            list.append(item);
        }
    }

    function reload() {
        tab(true);
        run(async () => {
            rows = await request(api + '&order=created_at.desc', {token});
            draw();
            notify('');
        });
    }

    el('member-close').onclick = () => dialog.close();
    dialog.onclose = () => { if (!dialog.open) input.value = pin.value = ''; };
    el('logos-tab').onclick = () => tab(false);
    el('users-tab').onclick = el('reload-members').onclick = reload;
    el('new-member').onclick = () => show('เพิ่มผู้ใช้');
    search.oninput = filter.onchange = draw;
    return {
        open() { el('admin-tabs').hidden = false; tab(false); },
        clear() {
            rows = [];
            search.value = filter.value = input.value = pin.value = '';
            dialog.close();
            el('member-heading').textContent = el('member-help').textContent = '';
            el('member-ok').onclick = null;
            draw();
            tab(false);
            el('admin-tabs').hidden = true;
        }
    };
})();
