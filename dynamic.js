'use strict';
const DynamicQR = (() => {
    const el = id => document.getElementById(id);
    const input = el('data-url'), note = el('dynamic-note');
    const base = '/rest/v1/qr_dynamic';
    const endpoint = new URL(location.hostname==='cpdkk-smart-tools.pages.dev'?'go':'go.html', location.href);
    const publicRoutes=['https://cpdkhonkaen.github.io/QR-Code-CPDKK/go.html','https://cpdkk-smart-tools.pages.dev/go','https://cpdkk-smart-tools.pages.dev/go.html'];
    function historyKey(value) {
        if (!value) return value;
        const [base,id]=value.split('#');
        return publicRoutes.includes(base) && id && value===base+'#'+id ? endpoint.href+'#'+id : value;
    }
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
        if (!Workspace.safe(value) || url.href.length > 8192 ||
            ['bit.ly','tinyurl.com','t.co','is.gd','shorturl.at','cutt.ly'].includes(url.hostname) ||
            url.hostname === shortBase.hostname ||
            publicRoutes.includes(url.origin+url.pathname) ||
            (url.origin === endpoint.origin && [endpoint.pathname,legacyBase.pathname,legacyBase.pathname.slice(0,-1),legacyBase.pathname+'index.html'].includes(url.pathname))) throw Error();
        return url.href;
    }
    const date = v => new Date(v).toLocaleString('th-TH');
    let account, linkSequence=0, links=[], page=0;
    const query=el('link-search'), creator=el('link-owner'), statusFilter=el('link-state');
    const stateOf=row=>!row.active?'พัก':Date.parse(row.starts_at)>Date.now()?'รอเริ่ม':
        Date.parse(row.ends_at)<=Date.now()?'หมดอายุ':'เปิด';
    function filtered() {
        const text=query.value.trim().toLowerCase();
        return links.filter(r=>(!creator.value || creator.value===r.member_id) &&
            (!statusFilter.value || stateOf(r)===statusFilter.value) &&
            [r.title,middle(r),r.target,r.owner?.display_name,r.owner?.work_group].join(' ').toLowerCase().includes(text));
    }
    function drawLinks() {
        if (!account) return;
        const rows=filtered(), pages=Math.max(1,Math.ceil(rows.length/10));
        page=Math.min(page,pages-1);
        shortList.textContent=(account.admin?'ทุกบัญชี · ':'')+rows.length+' จาก '+links.length+' รายการ';
        el('link-pager').hidden=pages===1;
        el('link-page').textContent='หน้า '+(page+1)+' / '+pages;
        el('link-prev').disabled=!page;
        el('link-next').disabled=page>=pages-1;
        if (!rows.length) { shortList.textContent=links.length?'ไม่พบลิงก์ตามตัวกรอง':'ยังไม่มีลิงก์สั้น'; return; }
        const table=el('short-table').content.cloneNode(true);
        if (!account.admin) table.querySelector('.owner').remove();
        shortList.append(table);
        rows.slice(page*10,page*10+10).forEach(row=>render(row,row.owner));
    }
    query.oninput=creator.onchange=statusFilter.onchange=()=>{page=0;drawLinks();};
    el('link-prev').onclick=()=>{page--;drawLinks();};
    el('link-next').onclick=()=>{page++;drawLinks();};
    el('link-export').onclick=()=>Workspace.csv('Smart-Short-Link',[['ชื่อ','ลิงก์สั้น','ปลายทาง','ผู้สร้าง','สถานะ','ยอดเปิด','สร้างเมื่อ'],
        ...filtered().map(r=>[r.title,middle(r),r.target,r.owner?.display_name || account.display_name,stateOf(r),r.scans,r.created_at])]);
    function reset(user) {
        account = user;
        links=[];page=0;linkSequence++;
        query.value=statusFilter.value='';
        creator.replaceChildren(new Option('ทุกผู้สร้าง',''));
        creator.hidden=!user?.admin;
        el('link-pager').hidden=true;
        shortList.replaceChildren();
        formShort.reset();
        feedback.textContent = '';
        el('manage-account').hidden = !user?.admin;
        el('dynamic-form').replaceChildren();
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
        note.textContent = LinkPage.is(row.target) ? 'พร้อมดาวน์โหลด QR • แก้ไขปุ่มใน Smart Link Page ได้โดยใช้ QR เดิม' :
            row.slug ? 'เปลี่ยนปลายทางได้ใน Smart Short Link' : 'พร้อมดาวน์โหลด Dynamic QR • เปลี่ยนปลายทางใน “ประวัติของฉัน”';
        updateQR();
        input.scrollIntoView({block:'center'});
    }
    input.addEventListener('input', () => {
        note.textContent = '';
    });
    function localTime(v) {
        if (!v) return '';
        const d = new Date(v);
        return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
    }
    async function copy(value) {
        try { await navigator.clipboard.writeText(value); Toast.fire({title:'คัดลอกแล้ว',icon:'success'}); }
        catch { prompt('คัดลอก URL',value); }
    }
    async function statistics(row,log) {
        const [detail]=await LogoLibrary.request(base+'?select=daily,edits&id=eq.'+row.id,{token:account.token});
        log.textContent = 'จำนวนเปิดลิงก์รายวัน (เวลาไทย)\n' +
            (Object.keys(detail.daily).sort().reverse().map(day=>day+' · '+detail.daily[day]+' ครั้ง').join('\n') || 'ยังไม่มี') +
            '\n\nประวัติการเปลี่ยนปลายทาง\n' + (detail.edits.map(e=>date(e.at)+'\n'+e.from+' → '+e.to).join('\n\n') || 'ยังไม่มี');
    }
    function editControls(form,row,url) {
        const info=document.createElement('p'), active=document.createElement('input'), label=document.createElement('label');
        active.type='checkbox';
        active.checked=row.active;
        label.append(active,' เปิดใช้งานลิงก์');
        info.className='dynamic-summary';
        info.textContent=stateOf(row)+' · เปิด '+row.scans+' ครั้ง'+(row.owner?' · '+[row.owner.display_name,row.owner.job_title,row.owner.work_group].filter(Boolean).join(' · '):'');
        form.prepend(info);
        const tools=document.createElement('div');
        tools.className='qr-tools mt-3';
        for (const [text,value] of [
            ['คัดลอกลิงก์กลาง',()=>middle(row)],
            ['คัดลอกปลายทาง',()=>url.value],
            ['สร้างภาพ',null]
        ]) {
            const b=document.createElement('button');
            b.type='button'; b.textContent=text;
            b.onclick=async()=>{
                if (!value) { Swal.close(); show(row); return; }
                try {
                    await navigator.clipboard.writeText(value());
                    b.textContent='คัดลอกแล้ว ✓';
                    setTimeout(()=>b.textContent=text,1500);
                } catch { prompt('คัดลอก URL',value()); }
            };
            tools.append(b);
        }
        const details=document.createElement('details'),heading=document.createElement('summary'),log=document.createElement('div');
        heading.textContent='สถิติ / ประวัติการแก้ไข';
        heading.className='cursor-pointer text-emerald-800 font-bold';
        log.className='dynamic-log';
        details.append(heading,log);
        details.ontoggle=async()=>{
            if (!details.open || log.textContent) return;
            log.textContent='กำลังโหลด…';
            try { await statistics(row,log); } catch { log.textContent='โหลดสถิติไม่ได้'; }
        };
        form.append(label,tools,details);
        return active;
    }
    async function edit(row) {
        if (LinkPage.is(row?.target)) return SmartPages.edit(row);
        const owner = account;
        if (!owner?.token) return;
        const host = el('dynamic-form');
        if (!row && host.firstChild) return;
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
        const url = field('URL ปลายทาง','url',row?.target || (note.textContent ? '' : input.value.trim()),8192);
        const start = field('เริ่มใช้งาน (เว้นว่างเพื่อเริ่มทันที)','datetime-local',localTime(row?.starts_at));
        const end = field('สิ้นสุด (เว้นว่างหากไม่หมดอายุ)','datetime-local',localTime(row?.ends_at));
        const active = row && !row.slug ? editControls(form,row,url) : null;
        form.onsubmit = e => e.preventDefault();
        async function save(invalid) {
            let target;
            try { target = destination(url.value); } catch { return invalid('กรอก URL เว็บไซต์ เช่น https://example.com ที่ไม่ใช่ลิงก์กลางของระบบ'); }
            if (!title.value.trim()) return invalid('กรุณาระบุชื่อ');
            if (start.value && end.value && start.value >= end.value) return invalid('เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม');
            if (owner !== account) return invalid('กรุณาเข้าสู่ระบบใหม่');
            const body = {title:title.value.trim(),target,
                starts_at:start.value ? new Date(start.value).toISOString() : null,
                ends_at:end.value ? new Date(end.value).toISOString() : null};
            if (!row) body.member_id = owner.id;
            if (active) body.active=active.checked;
            try { return await write(row,body); }
            catch { return invalid('บันทึกไม่ได้ กรุณาตรวจ URL หรือเข้าสู่ระบบใหม่'); }
        }
        if (!row) {
            const submit=document.createElement('button'), status=document.createElement('p');
            submit.type='submit';
            submit.textContent='สร้างและไปปรับแต่ง QR Code';
            status.setAttribute('role','status');
            url.placeholder='https://example.com';
            form.append(status,submit);
            form.onsubmit=async event=>{
                event.preventDefault();
                if (submit.disabled) return;
                submit.disabled=true;
                status.textContent='กำลังสร้าง…';
                try {
                    const created=await save(message=>{status.textContent=message;return false;});
                    if (!created || owner!==account) return;
                    host.replaceChildren();
                    if (el('section-dynamic').classList.contains('active')) show(created);
                    else Toast.fire({icon:'success',title:'สร้าง Dynamic QR แล้ว ดูได้ในประวัติของฉัน'});
                } finally { submit.disabled=false; }
            };
            host.append(form);
            return;
        }
        const result = await Swal.fire({
            title:row.slug ? 'แก้ไขลิงก์สั้น' : 'แก้ไข Dynamic QR', html:form,
            confirmButtonText:'บันทึก',confirmButtonColor:'#047857',
            showCancelButton:true,cancelButtonText:'ยกเลิก',showLoaderOnConfirm:true,
            allowOutsideClick:() => !Swal.isLoading(),
            preConfirm:()=>save(message=>{Swal.showValidationMessage(message);return false;})
        });
        if (result.isConfirmed && owner === account) await load(!!row.slug);
    }
    async function write(row,body) {
        const [saved] = await LogoLibrary.request(base + (row ? '?id=eq.'+row.id : ''),{
            token:account.token, method:row ? 'PATCH' : 'POST',body, headers:{Prefer:'return=representation'}
        });
        if (!saved) throw Error();
        return saved;
    }
    async function removeShort(row) {
        const user = account;
        if (!user?.token) return;
        const answer = await Swal.fire({
            titleText:'ย้ายลิงก์ไปถังขยะหรือไม่?',
            text:middle(row) + ' และ QR ที่ใช้ลิงก์นี้จะเปิดไม่ได้ กู้คืนได้ภายใน 30 วัน หลังจากนั้นชื่อย่อยังถูกสงวนไว้',
            icon:'warning', showCancelButton:true, focusCancel:true,
            confirmButtonText:'ย้ายไปถังขยะ', cancelButtonText:'ยกเลิก', confirmButtonColor:'#b42335'
        });
        if (!answer.isConfirmed || user !== account) return;
        const deleted = await LogoLibrary.request('/rest/v1/rpc/qr_delete_short',{
            token:user.token,method:'POST',body:{link:row.id}
        }).catch(error=>{ if(error.status===409) return 'protected'; throw error; });
        if (user !== account) return;
        if (deleted==='protected') return Swal.fire('ลิงก์นี้มี QR ที่ติดดาว','ต้องเอาดาวออกก่อนจึงจะลบลิงก์ได้','warning');
        if (deleted !== true) throw Error();
        if (feedback.textContent.endsWith(middle(row))) feedback.textContent = '';
        await load(true);
        if (user === account) Toast.fire({icon:'success',title:'ย้ายไปถังขยะแล้ว'});
    }
    function shortRow(row, owner, state, info) {
        const tr = shortList.querySelector('tbody').insertRow();
        tr.insertCell().append(info);
        if (row.title !== row.slug) {
            const title = document.createElement('strong');
            title.textContent = row.title;
            info.append(title);
        }
        const address = document.createElement('a');
        address.href = middle(row);
        address.textContent = address.href.replace(/^https:\/\//,'');
        address.target = '_blank';
        address.rel = 'noopener noreferrer';
        const destination = document.createElement('details');
        destination.className = 'destination';
        const summary = document.createElement('summary');
        summary.title = row.target;
        summary.textContent = 'ปลายทาง · ' + row.target;
        destination.append(summary);
        info.append(address,destination);
        if (account.admin) {
            const cell = tr.insertCell();
            cell.className = 'owner';
            cell.textContent = owner?.display_name || '—';
            if (owner?.work_group || owner?.job_title) {
                const group = document.createElement('small');
                group.textContent = owner.work_group || owner.job_title;
                cell.append(group);
            }
        }
        const status = tr.insertCell(), badge = document.createElement('span');
        status.className = 'status';
        badge.textContent = state === 'เปิด' ? 'ใช้งาน' : state;
        if (state === 'เปิด') badge.className = 'live';
        status.append(badge);
        const count = tr.insertCell();
        count.className = 'count';
        count.textContent = Number(row.scans).toLocaleString('th-TH');
        const actions = document.createElement('div');
        actions.className = 'short-actions';
        tr.insertCell().append(actions);
        const more = document.createElement('details');
        const label = document.createElement('summary');
        label.textContent = 'เพิ่มเติม';
        more.append(label);
        if (owner?.job_title) {
            const job = document.createElement('small');
            job.textContent = owner.job_title;
            more.append(job);
        }
        actions.append(more);
        return {actions,more};
    }
    function render(row, owner) {
        const info = document.createElement('div');
        info.className = 'flex-1 min-w-0';
        const controls = shortRow(row,owner,stateOf(row),info);
        if (row.starts_at || row.ends_at) {
            info.append((row.starts_at ? date(row.starts_at) : 'ทันที') + ' – ' + (row.ends_at ? date(row.ends_at) : 'ไม่หมดอายุ'));
        }
        function button(label,action,primary = false) {
            const b = document.createElement('button');
            b.className = 'rounded-lg border px-2 py-1 text-emerald-800';
            b.textContent = label;
            b.onclick = async () => {
                b.disabled = true;
                try { await action(); }
                catch { Swal.fire('ทำรายการไม่ได้ กรุณาโหลดใหม่'); }
                finally { b.disabled = false; }
            };
            if (primary) controls.actions.insertBefore(b,controls.more);
            else controls.more.append(b);
            return b;
        }
        button('คัดลอก',()=>copy(middle(row)),true);
        button('สร้าง QR',()=>show(row),true);
        const remove = button('ลบ',()=>removeShort(row),true);
        remove.classList.add('short-delete');
        remove.setAttribute('aria-label','ลบลิงก์ ' + row.slug);
        button('คัดลอกปลายทาง',()=>copy(row.target));
        button('แก้ไข',()=>edit(row));
        button(row.active ? 'พัก' : 'เปิดใช้',async () => {
            if (!confirm((row.active ? 'พักลิงก์ ' : 'เปิดลิงก์ ') + row.title + '?')) return;
            await write(row,{active:!row.active});
            await load(!!row.slug);
        });
        button('สถิติ / ประวัติ',async () => {
            const user=account;
            const log = document.createElement('div');
            log.className='dynamic-log';
            await statistics(row,log);
            if (user!==account) return;
            return Swal.fire({titleText:row.title,html:log,confirmButtonText:'ปิด'});
        });
    }
    function records(short=false) {
        return Workspace.all(base+'?select=id,member_id,title,slug,target,active,starts_at,ends_at,scans,created_at'+(account.admin ? ',owner:qr_members(display_name,job_title,work_group)' : '')+'&slug='+(short?'not.is.null':'is.null')+'&order=created_at.desc,id.desc',account);
    }
    async function load(short=true) {
        if (!account?.token) return;
        if (!short) return QrHistory.load();
        const version=++linkSequence;
        shortList.textContent='กำลังโหลด…';
        try {
            const rows=await records(true);
            if (version!==linkSequence) return;
            links=rows;
            const selected=creator.value;
            const people=new Map(rows.map(r=>[r.member_id,r.owner?.display_name || 'ไม่ระบุ']));
            creator.replaceChildren(new Option('ทุกผู้สร้าง',''),...[...people].map(([id,name])=>new Option(name,id)));
            if (people.has(selected)) creator.value=selected;
            drawLinks();
        } catch { if (version===linkSequence) shortList.textContent='โหลดไม่ได้ กรุณาเข้าสู่ระบบใหม่'; }
    }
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
            page=0;query.value=creator.value=statusFilter.value='';
            feedback.className = 'text-sm break-all text-emerald-800 font-semibold';
            feedback.textContent = 'สร้างลิงก์แล้ว • ' + middle(saved);
            await load(true);
        } catch (err) {
            if (owner === account) feedback.textContent = err.status === 409 ? 'ชื่อย่อนี้เคยใช้แล้ว กรุณาเลือกชื่อใหม่' : 'สร้างลิงก์ไม่ได้ กรุณาตรวจสอบ URL และการเข้าสู่ระบบ';
        } finally { submit.disabled = false; }
    };
    return {reset,load,records,middle,stateOf,edit,show,write,historyKey};
})();
