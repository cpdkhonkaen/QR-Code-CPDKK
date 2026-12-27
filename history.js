'use strict';

const QrHistory = (() => {
    const byId = id => document.getElementById(id);
    const list = byId('my-list'), more = byId('my-more'), status = byId('my-status');
    const search = byId('my-search'), result = byId('my-result');
    const kinds = {url:'ลิงก์', text:'ข้อความ', wifi:'Wi-Fi', phone:'โทรศัพท์', email:'อีเมล', promptpay:'พร้อมเพย์'};
    const members = '/rest/v1/qr_members?select=id,display_name';
    const history = '/rest/v1/qr_history?select=';
    let user, sequence = 0, timer;

    function api(account, path, method = 'GET', body) {
        return LogoLibrary.request(path, {
            method, body, headers:{'x-qr-member':account.code, Prefer:'return=representation'}
        });
    }

    function setUser(account) {
        user = account;
        sequence++;
        clearTimeout(timer);
        list.replaceChildren();
        search.value = byId('my-title').value = result.textContent = status.textContent = '';
        byId('my-save').checked = true;
        byId('my-display').textContent = account ? 'สวัสดี ' + account.display_name : '';
        byId('member-login').hidden = !!account;
        byId('nav-mine').style.display = account ? 'block' : 'none';
        byId('member-logout').hidden = byId('my-info').hidden = !account;
        document.querySelectorAll('#auth-btn,#auth-btn-desktop,a[href="manage.html"]').forEach(el => {
            el.style.display = account ? 'none' : '';
        });
        switchTab('create');
    }

    byId('member-login').onclick = async () => {
        const login = await Swal.fire({
            title:'เข้าสู่ระบบสมาชิก', input:'password', inputPlaceholder:'รหัสที่ได้รับจากผู้ดูแล',
            text:'รหัสภาษาอังกฤษต้องตรงทั้งตัวพิมพ์ใหญ่และเล็ก', inputAttributes:{autocomplete:'off', autocapitalize:'none', autocorrect:'off'}, confirmButtonText:'เข้าสู่ระบบ',
            showCancelButton:true, cancelButtonText:'ยกเลิก', showLoaderOnConfirm:true,
            preConfirm:async value => {
                let code = value.trim();
                const short = /^[A-Za-z0-9]{5,12}$/.test(code);
                if (short || /^QR-[A-Za-z0-9_-]{32}$/.test(code)) {
                    try {
                        if (short) {
                            code = await LogoLibrary.request('/rest/v1/rpc/qr_member_login', {
                                method:'POST', body:{pin:code}
                            });
                            if (code === 'wait') return Swal.showValidationMessage('ลองผิดหลายครั้ง กรุณารอ 1 นาที');
                            if (!code || code === 'invalid') return Swal.showValidationMessage('รหัสไม่ถูกต้องหรือบัญชีถูกระงับ');
                        }
                        const [row] = await api({code}, members);
                        if (row) return {...row, code};
                    } catch {
                        return Swal.showValidationMessage('เชื่อมต่อไม่ได้ กรุณาลองใหม่');
                    }
                }
                Swal.showValidationMessage('รหัสไม่ถูกต้องหรือบัญชีถูกระงับ');
            }
        });
        if (login.isConfirmed && login.value?.id) setUser(login.value);
    };
    byId('member-logout').onclick = () => {
        setUser(null);
        location.reload();
    };

    function snapshot(format) {
        result.textContent = '';
        if (!user || !byId('my-save').checked) return null;
        const title = byId('my-title').value.trim() || 'QR ' + kinds[currentType];
        return {account:user, data:{title, kind:currentType, format, member_id:user.id}};
    }

    function file(url, ext) {
        const link = document.createElement('a');
        link.download = 'QR_' + Date.now() + '.' + ext;
        link.href = url;
        link.click();
    }

    async function download(qr, entry) {
        const ext = entry.data.format;
        try {
            const blob = await qr.getRawData(ext);
            if (!blob?.size || entry.account !== user) return;
            const url = URL.createObjectURL(blob);
            file(url, ext);
            setTimeout(() => URL.revokeObjectURL(url), 30000);
            await save(entry, readLogo(ext === 'png' ? blob : await qr.getRawData('png')));
        } catch {
            if (user === entry.account) Swal.fire('สร้างไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง');
        }
    }

    async function save({account, data}, image) {
        if (account !== user) return;
        result.textContent = 'กำลังบันทึกประวัติ…';
        try {
            const image_data = await image;
            if (account !== user) return;
            if (!image_data.startsWith('data:image/png;base64,') || image_data.length > 4194304) {
                throw new RangeError();
            }
            const [saved] = await api(account, history + 'id', 'POST', {...data, image_data});
            if (!saved) throw new Error();
            if (account !== user) return;
            result.textContent = 'บันทึกในประวัติของฉันแล้ว';
            if (byId('section-mine').classList.contains('active')) load();
            Toast.fire({icon:'success',title:result.textContent});
        } catch (error) {
            if (account !== user) return;
            result.textContent = error instanceof RangeError ? 'ภาพใหญ่เกินไป กรุณาลดขนาด QR' :
                'บันทึกประวัติไม่ได้ กรุณาตรวจการเชื่อมต่อหรือเข้าสู่ระบบใหม่';
            Swal.fire('เริ่มดาวน์โหลดแล้ว แต่ไม่ได้บันทึกประวัติ', result.textContent, 'warning');
        }
    }

    async function action(row, remove) {
        const account = user;
        if (!account || (remove && !confirm('ลบ “' + row.title + '” ออกจากประวัติถาวรหรือไม่?'))) return;
        try {
            const [item] = await api(account, history + (remove ? 'id' : 'image_data') + '&id=eq.' + row.id,
                remove ? 'DELETE' : 'GET');
            if (user !== account) return;
            if (!item) throw new Error();
            if (remove) return load();
            if (!/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(item.image_data)) throw new Error();
            const answer = await Swal.fire({
                titleText:row.title, imageUrl:item.image_data, imageWidth:320, imageAlt:'QR Code',
                showCancelButton:true, cancelButtonText:'ปิด', confirmButtonText:'ดาวน์โหลด PNG'
            });
            if (answer.isConfirmed && account === user) file(item.image_data, 'png');
        } catch {
            if (account === user) Swal.fire('เปิดหรือลบรายการไม่ได้ กรุณาโหลดใหม่');
        }
    }

    function render(row) {
        const block = document.createElement('div');
        block.className = 'flex flex-wrap gap-3 items-center py-4';
        block.innerHTML = '<div class="flex-1 min-w-0 break-words"><strong></strong><p class="text-xs text-slate-500"></p></div>' +
            '<button class="text-sm text-emerald-700 border rounded-lg p-2">ดู / ดาวน์โหลด</button><button class="text-sm text-red-600 p-2">ลบ</button>';
        block.querySelector('strong').textContent = row.title;
        block.querySelector('p').textContent = [kinds[row.kind], row.format.toUpperCase(),
            new Date(row.created_at).toLocaleString('th-TH')].join(' · ');
        block.querySelector('button').onclick = () => action(row, false);
        block.lastChild.onclick = () => action(row, true);
        list.append(block);
    }

    async function load(append = false) {
        if (!user) return;
        const id = ++sequence;
        if (!append) list.replaceChildren();
        more.hidden = true;
        status.textContent = 'กำลังโหลด…';
        const query = search.value.trim();
        try {
            const [self] = await api(user, members);
            if (id !== sequence) return;
            if (!self) {
                setUser(null);
                return Swal.fire('รหัสใช้ไม่ได้แล้ว กรุณาติดต่อผู้ดูแล');
            }
            const rows = await api(user, history + 'id,title,kind,format,created_at&order=created_at.desc,id.desc&limit=21&offset=' +
                list.childElementCount + (query ? '&title=ilike.*' + encodeURIComponent(query) + '*' : ''));
            if (id !== sequence) return;
            rows.slice(0,20).forEach(render);
            more.hidden = rows.length <= 20;
            status.textContent = list.childElementCount ? 'เรียงจากล่าสุด • ดาวน์โหลดซ้ำได้เป็น PNG' :
                query ? 'ไม่พบชื่อที่ค้นหา' : 'ยังไม่มีประวัติ เมื่อดาวน์โหลด QR พร้อมเลือกเก็บภาพ รายการจะแสดงที่นี่';
        } catch {
            if (id === sequence) status.textContent = 'โหลดประวัติไม่ได้ กรุณาลองใหม่';
        }
    }
    byId('nav-mine').onclick = () => { switchTab('mine'); load(); };
    byId('my-refresh').onclick = () => load();
    more.onclick = () => load(true);
    search.oninput = () => {
        clearTimeout(timer);
        timer = setTimeout(() => load(), 350);
    };
    return {snapshot, download, save};
})();
