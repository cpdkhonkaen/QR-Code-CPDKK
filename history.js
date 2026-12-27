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
        if (observer) observer.disconnect();
        list.replaceChildren();
        search.value = byId('my-title').value = result.textContent = status.textContent = '';
        byId('my-save').checked = true;
        byId('my-display').textContent = account ? 'สวัสดี ' + account.display_name : '';
        byId('member-login').hidden = !!account;
        byId('nav-mine').style.display = account ? 'block' : 'none';
        byId('member-logout').hidden = byId('my-info').hidden = !account;
        switchTab('create');
    }

    byId('member-logout').onclick = () => {
        setUser(null);
        location.reload();
    };

    function snapshot(format, payload) {
        result.textContent = '';
        if (!user || !byId('my-save').checked) return null;
        const title = byId('my-title').value.trim() || 'QR ' + kinds[currentType];
        const data = {title, kind:currentType, format, member_id:user.id};
        if (currentType === 'url' && payload) data.destination_url = payload;
        return {account:user, data};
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

    function showUrl(container, url) {
        const text = document.createElement('span');
        text.title = url;
        text.dir = 'ltr';
        text.textContent = url;
        const copy = document.createElement('button');
        copy.textContent = 'คัดลอก URL';
        copy.setAttribute('aria-live', 'polite');
        copy.onclick = async () => {
            try {
                await navigator.clipboard.writeText(url);
                copy.textContent = 'คัดลอกแล้ว ✓';
            } catch {
                const range = document.createRange();
                range.selectNodeContents(text);
                const selection = window.getSelection();
                selection.removeAllRanges();
                selection.addRange(range);
                copy.textContent = 'เลือก URL แล้ว';
            }
            setTimeout(() => { copy.textContent = 'คัดลอก URL'; }, 2500);
        };
        container.replaceChildren(text, copy);
    }

    // Older entries contain only the image. Decode locally, one visible QR at a time.
    let decoder, queue = Promise.resolve();
    function loadDecoder() {
        if (!decoder) decoder = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';
            script.integrity = 'sha384-b5Ya4Bq3qCyz39m2ISh+4DxjAIljdeFwK/BsXLuj9gugaNwAcj/ia15fxNZL9Nlx';
            script.crossOrigin = 'anonymous';
            script.onload = () => resolve(window.jsQR);
            script.onerror = () => { decoder = null; reject(new Error()); };
            document.head.append(script);
        });
        return decoder;
    }

    async function readOldUrl(container, row, account) {
        if (!container.isConnected || account !== user) return;
        try {
            const [[item], decode] = await Promise.all([
                api(account, history + 'image_data&id=eq.' + row.id), loadDecoder()
            ]);
            if (!item?.image_data.startsWith('data:image/png;base64,')) throw new Error();
            const img = new Image();
            img.src = item.image_data;
            await img.decode();
            if (!container.isConnected || account !== user) return;
            const canvas = document.createElement('canvas');
            const size = Math.min(1000, img.naturalWidth);
            const edge = Math.round(size * 0.05);
            const side = canvas.width = canvas.height = size + 2 * edge;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = 'white';
            ctx.fillRect(0,0,side,side);
            ctx.drawImage(img,0,0,img.naturalWidth,img.naturalWidth,edge,edge,size,size);
            const qr = decode(ctx.getImageData(0,0,side,side).data,side,side);
            if (!qr?.data) throw new Error();
            showUrl(container, qr.data);
        } catch {
            container.textContent = 'อ่าน URL จากภาพไม่ได้';
            container.title = 'ลองเปิดภาพแล้วสแกนอีกครั้ง';
        }
    }

    const observer = typeof IntersectionObserver === 'function' && new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            observer.unobserve(entry.target);
            entry.target.readUrl();
        }
    });

    function render(row) {
        const block = document.createElement('tr');
        const name = document.createElement('button');
        name.className = 'history-name';
        name.textContent = row.title;
        name.title = row.title + ' • แตะเพื่อขยายหรือย่อชื่อ';
        name.setAttribute('aria-expanded', 'false');
        name.onclick = () => name.setAttribute('aria-expanded', String(name.getAttribute('aria-expanded') !== 'true'));
        block.insertCell().append(name);
        const destination = block.insertCell();
        destination.textContent = '—';
        block.insertCell().textContent = kinds[row.kind] + ' · ' + row.format.toUpperCase();
        block.insertCell().textContent = new Date(row.created_at).toLocaleString('th-TH');
        const actions = block.insertCell();
        actions.innerHTML = '<button class="border">ดู / ดาวน์โหลด</button><button class="history-delete">ลบ</button>';
        actions.firstChild.onclick = () => action(row, false);
        actions.lastChild.onclick = () => action(row, true);
        list.append(block);
        if (row.kind === 'url') {
            const box = document.createElement('div');
            box.className = 'history-url';
            destination.replaceChildren(box);
            if (row.destination_url) return showUrl(box, row.destination_url);
            box.textContent = 'กำลังอ่าน URL จากภาพ…';
            const account = user;
            box.readUrl = () => { queue = queue.then(() => readOldUrl(box, row, account)); };
            if (observer) observer.observe(box);
            else box.readUrl();
        }
    }

    async function load(append = false) {
        if (!user) return;
        const id = ++sequence;
        if (!append) {
            if (observer) observer.disconnect();
            list.replaceChildren();
        }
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
            const rows = await api(user, history + 'id,title,kind,format,created_at,destination_url&order=created_at.desc,id.desc&limit=21&offset=' +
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
    return {snapshot, download, save, setUser};
})();
