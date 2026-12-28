'use strict';

const Members = (() => {
    const api = '/rest/v1/qr_members?select=id,display_name,active,created_at,deleted_at,email,job_title,work_group&auth_id=not.is.null';
    const trash = el('member-trash');
    const dialog = el('member-editor'), input = el('member-value');
    const list = el('member-list'), search = el('member-search'), filter = el('member-filter');
    let rows = [];

    function tab(users, password = false) {
        el('admin-password').reset();
        el('password-page').hidden = !password;
        el('password-tab').setAttribute('aria-pressed', String(password));
        el('users-page').hidden = !users;
        el('logo-page').hidden = users || password;
        el('users-tab').setAttribute('aria-pressed', String(users));
        el('logos-tab').setAttribute('aria-pressed', String(!users && !password));
    }

    function show(action, row) {
        const name = row?.display_name;
        const edit = action === 'แก้ชื่อ';
        el('member-heading').textContent = action;
        el('member-help').textContent = edit ? 'ระบุชื่อผู้ใช้ไม่เกิน 80 ตัวอักษร' :
            name + ' • ประวัติเดิมจะยังอยู่';
        input.value = edit ? name || '' : '';
        input.readOnly = false;
        input.hidden = !edit;
        el('member-close').textContent = 'ยกเลิก';
        const ok = el('member-ok');
        ok.textContent = edit ? 'บันทึก' : 'ยืนยัน';
        ok.onclick = () => {
            if (edit && !input.value.trim()) return input.focus();
            const body = edit ? {display_name:input.value.trim()} :
                {active:!row.active};
            dialog.close();
            return run(() => save(row,body));
        };
        dialog.showModal();
        if (edit) input.focus();
    }

    async function save(row, body) {
        const [saved] = await request(api + '&id=eq.' + row.id + '&deleted_at=is.null', {
            token, body, method:'PATCH', headers:{Prefer:'return=representation'}
        });
        if (!saved) fail('ไม่พบผู้ใช้ กรุณาโหลดใหม่');
        Object.assign(row, saved);
        search.value = filter.value = '';
        draw();
        notify('บันทึกแล้ว');
    }

    function confirmTrash(row) {
        const restore = !!row.deleted_at;
        el('trash-heading').textContent = restore ? 'กู้คืนผู้ใช้นี้หรือไม่?' : 'ลบบัญชีนี้ถาวรหรือไม่?';
        el('trash-name').textContent = row.display_name + ' · ' + row.email;
        el('trash-info').textContent = restore
            ? 'บัญชีจะกลับมาในสถานะระงับ พร้อมประวัติ QR เดิม กดเปิดใช้งานเมื่อต้องการให้เข้าใช้ได้อีกครั้ง'
            : 'ลบแล้วกู้บัญชีไม่ได้ ลิงก์ Dynamic QR เดิมจะหยุดทำงาน ประวัติเดิมยังเก็บแยกไว้ในระบบ สมัครใหม่ด้วยอีเมลเดิมได้โดยเริ่มจากประวัติว่าง';
        const confirm = el('trash-confirm');
        confirm.textContent = restore ? 'กู้คืน' : 'ลบบัญชีถาวร';
        confirm.className = restore ? 'primary' : 'danger';
        confirm.onclick = () => {
            trash.close();
            return run(async () => {
                if (!restore) {
                    let removed;
                    try {
                        removed = await request('/rest/v1/rpc/qr_delete_account', {
                            token, method:'POST', body:{member:row.id, expected_email:row.email}
                        });
                    } catch (error) {
                        if (error.status === 401) throw error;
                        fail('ยืนยันผลลบไม่ได้ กรุณาโหลดรายชื่อใหม่และตรวจอีเมลบัญชี');
                    }
                    if (removed !== true) fail('ลบบัญชีไม่สำเร็จ กรุณาโหลดใหม่');
                    rows = rows.filter(item => item.id !== row.id);
                    draw();
                    notify('ลบบัญชีแล้ว สมัครใหม่ด้วยอีเมลเดิมได้');
                    return;
                }
                const condition = 'eq.' + encodeURIComponent(row.deleted_at);
                const [saved] = await request(api + '&id=eq.' + row.id + '&deleted_at=' + condition, {
                    token, method:'PATCH', headers:{Prefer:'return=representation'},
                    body:{active:false, deleted_at:null}
                });
                if (!saved) fail('ข้อมูลผู้ใช้เปลี่ยนไป กรุณาโหลดรายการใหม่');
                Object.assign(row, saved);
                filter.value = 'inactive';
                draw();
                notify('กู้คืนแล้ว บัญชียังระงับอยู่');
            });
        };
        trash.showModal();
    }

    el('trash-cancel').onclick = () => trash.close();
    trash.onclose = () => {
        el('trash-name').textContent = '';
        el('trash-confirm').onclick = null;
    };

    function draw() {
        list.replaceChildren();
        const deleted = filter.value === 'trash';
        const group = rows.filter(r => !!r.deleted_at === deleted);
        const visible = group.filter(r => [r.display_name,r.email,r.job_title,r.work_group].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())
            && (deleted || !filter.value || r.active === (filter.value === 'active')));
        el('member-count').textContent = (deleted ? 'ถังขยะ • ' : '') + 'แสดง ' + visible.length + ' จาก ' + group.length + ' บัญชี';
        for (const row of visible) {
            const item = document.createElement('div');
            item.className = 'member-row';
            item.innerHTML = '<div class="identity"><strong></strong><small></small></div><span></span><div class="actions-row"></div>';
            item.querySelector('strong').textContent = row.display_name;
            item.querySelector('small').textContent = (deleted ? 'ลบเมื่อ ' : 'เพิ่มเมื่อ ') +
                new Date(row.deleted_at || row.created_at).toLocaleDateString('th-TH');
            if (row.email) item.querySelector('small').textContent = [row.job_title,row.work_group,row.email,item.querySelector('small').textContent].filter(Boolean).join(' · ');
            const status = item.querySelector('span');
            status.className = row.active ? 'status' : 'status inactive';
            status.textContent = deleted ? 'ลบแล้ว' : row.active ? 'เปิดใช้งาน' : 'ระงับแล้ว';
            for (const label of deleted ? [] : row.id === managerId ? ['แก้ชื่อ'] : ['แก้ชื่อ',row.active ? 'ระงับ' : 'เปิดใช้งาน']) {
                const button = document.createElement('button');
                button.textContent = label;
                button.onclick = () => show(label, row);
                item.lastChild.append(button);
            }
            const action = document.createElement('button');
            action.textContent = deleted ? 'กู้คืน' : 'ลบ';
            action.className = deleted ? 'primary' : 'danger';
            action.onclick = () => confirmTrash(row);
            if (row.id !== managerId) item.lastChild.append(action);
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
    dialog.onclose = () => { if (!dialog.open) input.value = ''; };
    el('password-tab').onclick = () => tab(false, true);
    el('logos-tab').onclick = () => tab(false);
    el('users-tab').onclick = el('reload-members').onclick = reload;
    search.oninput = filter.onchange = draw;
    return {
        open() { el('admin-tabs').hidden = false; tab(false); },
        clear() {
            rows = [];
            search.value = filter.value = input.value = '';
            dialog.close();
            trash.close();
            el('member-heading').textContent = el('member-help').textContent = '';
            el('member-ok').onclick = null;
            draw();
            tab(false);
            el('admin-tabs').hidden = true;
        }
    };
})();
