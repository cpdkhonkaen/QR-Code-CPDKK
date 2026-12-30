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
    let entries=[];
    function mergeHistory(images,links) {
        const groups=new Map(links.map(link=>[DynamicQR.middle(link),{link,files:[]}]));
        const rows=[...groups.values()];
        for (const image of images) {
            const group=groups.get(image.destination_url);
            if (group) group.files.push(image);
            else rows.push({files:[image]});
        }
        return rows;
    }
    function visibleEntries() {
        const term=search.value.trim().toLowerCase();
        const matches=value=>value?.toLowerCase().includes(term);
        const rows=[];
        for (const {link,files} of entries) {
            const allNames=!term || matches(link?.title) || matches(LinkPage.is(link?.target)?DynamicQR.middle(link):link?.target);
            const selected=files.filter(f=>(allNames || matches(f.title)) && (!onlyStarred || f.star_slot!=null) &&
                (!folder.value || folder.value===(f.folder_id || 'none')));
            if (!selected.length && (files.length || !allNames || onlyStarred || (folder.value && folder.value!=='none'))) continue;
            rows.push({link,files:selected,created:(selected[0] || link).created_at});
        }
        return rows.sort((a,b)=>Date.parse(b.created)-Date.parse(a.created));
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
        draw();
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
    byId('history-export').onclick=()=>{
        const data=[['ชื่องาน','ประเภท','ไฟล์','สร้างเมื่อ','ปลายทาง','ติดดาว','โฟลเดอร์','ลิงก์กลาง','สถานะ','ยอดเปิด','ผู้สร้าง','ชื่อไฟล์เดิม']];
        for (const {link,files} of visibleEntries()) {
            for (const f of files.length?files:[null]) data.push([
                link?.title || f.title,LinkPage.is(link?.target)?'Smart Link Page':link?'Dynamic QR':kinds[f.kind],f?.format,(f || link).created_at,
                LinkPage.is(link?.target)?DynamicQR.middle(link):link?.target || f?.destination_url,!!f?.star_slot,f?folderName(f.folder_id):'',
                link?DynamicQR.middle(link):'',link?DynamicQR.stateOf(link):'',link?.scans,
                link?.owner?.display_name || user.display_name,f?.title
            ]);
        }
        Workspace.csv('QR-history',data);
    };
    function api(account, path, method = 'GET', body) {
        return LogoLibrary.request(path, {
            method, body, token:account.token, headers:{Prefer:'return=representation'}
        });
    }

    function setUser(account) {
        user = account;
        entries=[];
        folders=[];
        folder.replaceChildren(new Option('ทุกโฟลเดอร์',''));
        byId('folder-rename').hidden=true;
        if (account) Workspace.maintain(account).catch(()=>console.warn('รอล้างถังขยะครั้งถัดไป'));
        onlyStarred = false;
        starFilter.setAttribute('aria-pressed','false');
        starCount.textContent = 'ติดดาว 0/20';
        DynamicQR.reset(account);
        SmartPages.reset(account);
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
        const view=url.searchParams.get('view');
        if (account?.token && ['short','pages'].includes(view)) {
            url.searchParams.delete('view');
            window.history.replaceState(null,'',url);
            byId('nav-'+view).click();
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

    function render({files,link}) {
        const block=list.insertRow();
        const first=block.insertCell(),dest=block.insertCell(),kind=block.insertCell(),date=block.insertCell(),actions=block.insertCell();
        const title=document.createElement('div'),name=document.createElement('button');
        title.className='history-title';
        name.className='history-name';
        name.textContent=link?.title || files[0].title;
        name.title=name.textContent+' • แตะเพื่อขยายหรือย่อชื่อ';
        name.setAttribute('aria-expanded','false');
        name.onclick=()=>name.setAttribute('aria-expanded',String(name.getAttribute('aria-expanded')!=='true'));
        title.append(name);first.append(title);
        const star=document.createElement('button'),tag=document.createElement('button'),remove=document.createElement('button');
        if (files.length) {
            star.className='star-toggle';
            title.prepend(star);
            tag.className='folder-tag';
            first.append(tag);
            const preview=document.createElement('button');
            preview.className='border';
            preview.textContent='ดู / ดาวน์โหลด';
            actions.append(preview);
            remove.textContent='ลบ';
            remove.className='history-delete';
            remove.title=link?'ย้ายภาพไปถังขยะ โดยลิงก์ยังทำงานอยู่':'ย้ายไปถังขยะ';
            actions.append(remove);
            function selectFile(file) {
                date.textContent=new Date(file.created_at).toLocaleString('th-TH');
                tag.textContent='📁 '+folderName(file.folder_id)+' · ย้าย';
                tag.onclick=()=>move(file);
                preview.onclick=()=>action(file,false);
                remove.onclick=()=>action(file,true);
                paintStar(file,star,remove);
                star.onclick=()=>toggleStar(file,star,remove);
            }
            if (files.length>1) {
                const picker=document.createElement('select');
                picker.setAttribute('aria-label','เลือกภาพที่บันทึกไว้');
                picker.className='max-w-full text-xs border rounded';
                files.forEach((f,i)=>picker.add(new Option((i+1)+'/'+files.length+' · '+f.title+' · '+f.format.toUpperCase()+' · '+new Date(f.created_at).toLocaleString('th-TH'),i)));
                picker.onchange=()=>selectFile(files[picker.selectedIndex]);
                first.append(picker);
            }
            selectFile(files[0]);
        } else date.textContent=new Date(link.created_at).toLocaleString('th-TH');
        if (link) {
            const badge=document.createElement('span'),edit=document.createElement('button');
            badge.className='dynamic-badge';
            badge.textContent=LinkPage.is(link.target)?'Smart Link Page':'Dynamic QR';
            badge.title=DynamicQR.stateOf(link)+' · เปิด '+link.scans+' ครั้ง';
            kind.append(badge);
            edit.className='dynamic-edit';
            edit.textContent='แก้ไข';
            edit.onclick=()=>DynamicQR.edit(link);
            actions.insertBefore(edit,files.length?remove:null);
            if (link.member_id!==user.id && link.owner) {
                const author=document.createElement('small');
                author.textContent='ผู้สร้าง · '+link.owner.display_name;first.append(author);
            }
        } else kind.textContent=kinds[files[0].kind]+' · '+files[0].format.toUpperCase();
        const row=files[0];
        if (link || row.kind==='url') {
            const box=document.createElement('div');
            box.className='history-url';
            dest.append(box);
            if (link || row.destination_url) return showUrl(box,LinkPage.is(link?.target)?DynamicQR.middle(link):link?.target || row.destination_url);
            box.textContent='กำลังอ่าน URL จากภาพ…';
            const account=user;
            box.readUrl=()=>{queue=queue.then(()=>readOldUrl(box,row,account));};
            if (observer) observer.observe(box);
            else box.readUrl();
        } else dest.textContent='—';
    }

    function draw(append=false) {
        if (!user) return;
        if (!append) {
            if (observer) observer.disconnect();
            list.replaceChildren();
        }
        const rows=visibleEntries(),offset=list.childElementCount;
        rows.slice(offset,offset+20).forEach(render);
        more.hidden=rows.length<=offset+20;
        status.textContent=rows.length?rows.length+' รายการ • เรียงจากล่าสุด'+(user.admin?' • รวม Dynamic QR ของทุกบัญชี':''):
            search.value.trim() || folder.value || onlyStarred?'ไม่พบรายการตามตัวกรอง':'ยังไม่มีประวัติการสร้าง QR';
    }
    async function load() {
        if (!user) return;
        const id=++sequence, account=user;
        if (observer) observer.disconnect();
        list.replaceChildren();
        more.hidden=true;
        status.textContent='กำลังโหลด…';
        try {
            const [self]=await api(account,members+'&active=is.true&id=eq.'+account.id);
            if (id!==sequence) return;
            if (!self) {
                QrSession.start(null);
                return Swal.fire('รหัสใช้ไม่ได้แล้ว กรุณาติดต่อผู้ดูแล');
            }
            const [images,links]=await Promise.all([
                Workspace.all(history+'id,title,kind,format,created_at,destination_url,star_slot,folder_id&order=created_at.desc,id.desc',account),
                DynamicQR.records(),refreshFolders()
            ]);
            if (id!==sequence) return;
            entries=mergeHistory(images,links);
            starCount.textContent='ติดดาว '+images.filter(f=>f.star_slot!=null).length+'/20';
            draw();
        } catch {
            if (id===sequence) status.textContent='โหลดประวัติไม่ได้ กรุณาลองใหม่';
        }
    }
    starFilter.onclick=()=>{
        onlyStarred=!onlyStarred;
        starFilter.setAttribute('aria-pressed',String(onlyStarred));
        draw();
    };
    byId('nav-mine').onclick=()=>{switchTab('mine');load();};
    byId('my-refresh').onclick=()=>load();
    more.onclick=()=>draw(true);
    search.oninput=()=>{
        clearTimeout(timer);
        timer=setTimeout(()=>draw(),200);
    };
    return {snapshot, save, setUser, load};
})();
