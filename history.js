'use strict';

const QrHistory = (() => {
    const byId = id => document.getElementById(id);
    const list = byId('my-list'), more = byId('my-more'), status = byId('my-status');
    const search = byId('my-search'), result = byId('my-result');
    const kinds = {url:'ลิงก์', text:'ข้อความ', wifi:'Wi-Fi', phone:'โทรศัพท์', email:'อีเมล', promptpay:'พร้อมเพย์'};
    const members = '/rest/v1/qr_members?select=id,display_name';
    const history = '/rest/v1/qr_history?select=';
    const starFilter = byId('star-filter'), starCount = byId('star-count');
    let onlyStarred = false, savingStar = false;
    let user, sequence = 0, timer;
    const folder=byId('folder'), foldersPath='/rest/v1/qr_folders';
    let folders=[];
    function folderName(id) { return folders.find(f=>f.id===id)?.title || 'ไม่จัดหมวด'; }
    function filters() {
        return (onlyStarred ? '&star_slot=not.is.null':'') +
            (folder.value ? '&folder_id='+(folder.value==='none'?'is.null':'eq.'+folder.value):'') +
            (search.value.trim() ? '&title=ilike.*'+encodeURIComponent(search.value.trim())+'*':'');
    }
    async function refreshFolders(selected=folder.value) {
        const account=user;
        const rows=await Workspace.all(foldersPath+'?select=id,title&order=title,id',account);
        if (account!==user) return;
        folders=rows;
        folder.replaceChildren(new Option('ทุกโฟลเดอร์',''),new Option('ไม่จัดหมวด','none'),...rows.map(r=>new Option(r.title,r.id)));
        folder.value=selected;
        byId('folder-rename').hidden=!folder.value || folder.value==='none';
    }
    folder.onchange=()=>{
        byId('folder-rename').hidden=!folder.value || folder.value==='none';
        load();
    };
    async function editFolder(rename) {
        const account=user, id=folder.value;
        if (!account) return;
        const a=await Swal.fire({title:rename?'เปลี่ยนชื่อโฟลเดอร์':'สร้างโฟลเดอร์',input:'text',inputValue:rename?folderName(id):'',
            inputAttributes:{maxlength:60},showCancelButton:true,cancelButtonText:'ยกเลิก',confirmButtonText:'บันทึก',
            inputValidator:v=>v.trim()?undefined:'กรุณาระบุชื่อ'});
        if (!a.isConfirmed || user!==account) return;
        try {
            const body={title:a.value.trim()};
            if (!rename) body.member_id=account.id;
            const [saved]=await api(account,foldersPath+(rename?'?id=eq.'+id:''),rename?'PATCH':'POST',body);
            if (account!==user) return;
            await refreshFolders(rename?saved.id:folder.value); load();
            Toast.fire({icon:'success',title:rename?'เปลี่ยนชื่อแล้ว':'สร้างแล้ว • กดชื่อโฟลเดอร์ใต้ QR เพื่อย้าย'});
        } catch { Swal.fire('บันทึกไม่ได้ กรุณาตรวจสอบชื่อซ้ำ'); }
    }
    byId('folder-new').onclick=()=>editFolder(false);
    byId('folder-rename').onclick=()=>editFolder(true);
    async function move(row) {
        const account=user;
        if (!folders.length) return editFolder(false);
        const a=await Swal.fire({titleText:'ย้าย '+row.title,input:'select',inputOptions:Object.fromEntries([['none','ไม่จัดหมวด'],...folders.map(f=>[f.id,f.title])]),
            inputValue:row.folder_id || 'none',showCancelButton:true,cancelButtonText:'ยกเลิก',confirmButtonText:'ย้าย'});
        if (!a.isConfirmed || user!==account) return;
        try {
            await api(account,history+'id&id=eq.'+row.id,'PATCH',{folder_id:a.value==='none'?null:a.value});
            load();
        } catch { Swal.fire('ย้ายรายการไม่ได้'); }
    }
    byId('history-export').onclick=async()=>{
        try {
            const rows=await Workspace.all(history+'title,kind,format,created_at,destination_url,star_slot,folder_id&order=created_at.desc,id.desc'+filters(),user);
            Workspace.csv('QR-history',[['ชื่องาน','ประเภท','ไฟล์','สร้างเมื่อ','ปลายทาง','ติดดาว','โฟลเดอร์'],...rows.map(r=>[r.title,kinds[r.kind],r.format,r.created_at,r.destination_url,!!r.star_slot,folderName(r.folder_id)])]);
        } catch { Swal.fire('ส่งออกประวัติไม่ได้'); }
    };

    function api(account, path, method = 'GET', body) {
        return LogoLibrary.request(path, {
            method, body, token:account.token, headers:{Prefer:'return=representation'}
        });
    }

    function setUser(account) {
        user = account;
        folders=[];
        folder.replaceChildren(new Option('ทุกโฟลเดอร์',''));
        byId('folder-rename').hidden=true;
        if (account) Workspace.maintain(account).catch(()=>console.warn('รอล้างถังขยะครั้งถัดไป'));
        onlyStarred = false;
        starFilter.setAttribute('aria-pressed','false');
        starCount.textContent = 'ติดดาว 0/20';
        DynamicQR.reset(account);
        sequence++;
        clearTimeout(timer);
        if (observer) observer.disconnect();
        list.replaceChildren();
        search.value = byId('my-title').value = result.textContent = status.textContent = '';
        byId('my-save').checked = true;
        byId('my-display').title = byId('my-display').textContent = account ? 'สวัสดี ' + account.display_name : '';
        byId('member-login').hidden = !!account;
        byId('nav-mine').style.display = account ? 'block' : 'none';
        const shortTab = byId('nav-short');
        shortTab.hidden = !account?.token;
        shortTab.style.display = account?.token ? 'flex' : 'none';
        byId('member-logout').hidden = byId('my-info').hidden = !account;
        const url = new URL(location.href);
        if (account?.token && url.searchParams.get('view') === 'short') {
            url.searchParams.delete('view');
            window.history.replaceState(null,'',url);
            shortTab.click();
        } else switchTab('create');
    }

    byId('member-logout').onclick = QrSession.logout;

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

    async function save({account, data}, image) {
        if (account !== user) return;
        result.textContent = 'กำลังบันทึกประวัติ…';
        try {
            if (image.type!=='image/png' || image.size>4194304) throw new RangeError();
            const image_key=crypto.randomUUID();
            await LogoLibrary.request(Workspace.bucket+'/'+account.id+'/'+image_key+'.png',{method:'POST',token:account.token,body:image});
            if (account !== user) return;
            const [saved] = await api(account, history + 'id', 'POST', {...data, image_key});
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
        if (!account || (remove && !confirm('ย้าย “' + row.title + '” ไปถังขยะหรือไม่? กู้คืนได้ภายใน 30 วัน'))) return;
        try {
            if (remove) {
                if (!await Workspace.rpc('trash',{id:row.id},account)) throw Error();
                return load();
            }
            const item={image_data:await Workspace.image(account,row.id)};
            if (user !== account) return;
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
    let queue = Promise.resolve();

    async function readOldUrl(container, row, account) {
        if (!container.isConnected || account !== user) return;
        try {
            const item={image_data:await Workspace.image(account,row.id)};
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
            const qr = jsQR(ctx.getImageData(0,0,side,side).data,side,side);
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

    const starSlots = account => api(account, history + 'star_slot&star_slot=not.is.null&limit=20');

    function paintStar(row, button, remove) {
        const on = row.star_slot != null;
        button.textContent = on ? '★' : '☆';
        button.title = on ? 'เอาดาวออก' : 'ติดดาวเพื่อป้องกันการล้างประวัติ';
        button.setAttribute('aria-label',button.title + ' ' + row.title);
        button.setAttribute('aria-pressed',String(on));
        remove.hidden = on;
    }

    async function toggleStar(row, button, remove) {
        if (savingStar || !user) return;
        const account = user;
        savingStar = button.disabled = true;
        try {
            const slots = await starSlots(account);
            if (user !== account || !button.isConnected) return;
            const adding = row.star_slot == null;
            const free = Array.from({length:20},(_,i)=>i+1).find(n=>!slots.some(s=>s.star_slot===n));
            if (adding && !free) {
                starCount.textContent = 'ติดดาว 20/20';
                return Swal.fire('ติดดาวครบ 20 รายการแล้ว','เอาดาวออกจากรายการอื่นก่อนเพิ่มรายการใหม่','info');
            }
            const condition = adding ? 'is.null' : 'eq.' + row.star_slot;
            const [saved] = await api(account,history+'id,star_slot&id=eq.'+row.id+'&star_slot='+condition,
                'PATCH',{star_slot:adding ? free : null});
            if (user !== account) return;
            if (!saved) throw Error();
            row.star_slot = saved.star_slot;
            paintStar(row,button,remove);
            if (onlyStarred || !button.isConnected) return load();
            starCount.textContent = 'ติดดาว ' + (slots.length + (adding ? 1 : -1)) + '/20';
        } catch {
            if (user === account) {
                load();
                Swal.fire('เปลี่ยนดาวไม่ได้','กำลังโหลดข้อมูลล่าสุด กรุณาลองอีกครั้ง','warning');
            }
        } finally {
            savingStar = button.disabled = false;
        }
    }

    function render(row) {
        const block = document.createElement('tr');
        const name = document.createElement('button');
        name.className = 'history-name';
        name.textContent = row.title;
        name.title = row.title + ' • แตะเพื่อขยายหรือย่อชื่อ';
        name.setAttribute('aria-expanded', 'false');
        name.onclick = () => name.setAttribute('aria-expanded', String(name.getAttribute('aria-expanded') !== 'true'));
        const title = document.createElement('div'), star = document.createElement('button');
        title.className = 'history-title';
        star.className = 'star-toggle';
        title.append(star,name);
        const tag=document.createElement('button');
        tag.className='folder-tag';
        tag.textContent='📁 '+folderName(row.folder_id)+' · ย้าย';
        tag.onclick=()=>move(row);
        block.insertCell().append(title,tag);
        const destination = block.insertCell();
        destination.textContent = '—';
        block.insertCell().textContent = kinds[row.kind] + ' · ' + row.format.toUpperCase();
        block.insertCell().textContent = new Date(row.created_at).toLocaleString('th-TH');
        const actions = block.insertCell();
        actions.innerHTML = '<button class="border">ดู / ดาวน์โหลด</button><button class="history-delete">ลบ</button>';
        actions.firstChild.onclick = () => action(row, false);
        actions.lastChild.onclick = () => action(row, true);
        paintStar(row,star,actions.lastChild);
        star.onclick = () => toggleStar(row,star,actions.lastChild);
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
            if (!append) await refreshFolders();
            if (id!==sequence) return;
            const [self] = await api(user, members + "&active=is.true&id=eq." + user.id);
            if (id !== sequence) return;
            if (!self) {
                QrSession.start(null);
                return Swal.fire('รหัสใช้ไม่ได้แล้ว กรุณาติดต่อผู้ดูแล');
            }
            const [slots,rows] = await Promise.all([starSlots(user),api(user, history +
                'id,title,kind,format,created_at,destination_url,star_slot,folder_id' + filters() +
                '&order=created_at.desc,id.desc&limit=21&offset=' +
                list.childElementCount)]);
            if (id !== sequence) return;
            starCount.textContent = 'ติดดาว ' + slots.length + '/20';
            rows.slice(0,20).forEach(render);
            more.hidden = rows.length <= 20;
            status.textContent = list.childElementCount ? 'เรียงจากล่าสุด • ดาวน์โหลดซ้ำได้เป็น PNG' :
                query ? 'ไม่พบชื่อที่ค้นหา' : onlyStarred ? 'ยังไม่มีรายการติดดาว กด ☆ ที่หน้าชื่อ QR เพื่อติดดาว' : 'ยังไม่มีประวัติ เมื่อดาวน์โหลด QR พร้อมเลือกเก็บภาพ รายการจะแสดงที่นี่';
        } catch {
            if (id === sequence) status.textContent = 'โหลดประวัติไม่ได้ กรุณาลองใหม่';
        }
    }
    starFilter.onclick = () => {
        onlyStarred = !onlyStarred;
        starFilter.setAttribute('aria-pressed',String(onlyStarred));
        load();
    };
    byId('nav-mine').onclick = () => { switchTab('mine'); load(); DynamicQR.load(); };
    byId('my-refresh').onclick = () => load();
    more.onclick = () => load(true);
    search.oninput = () => {
        clearTimeout(timer);
        timer = setTimeout(() => load(), 350);
    };
    return {snapshot, save, setUser};
})();
