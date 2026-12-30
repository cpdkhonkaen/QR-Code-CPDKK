'use strict';
const SmartPages = (() => {
    const root=document.getElementById('section-pages');
    let user, version=0;
    function node(tag,cls='',text) {
        const n=document.createElement(tag);
        n.className=cls;
        if (text!=null) n.textContent=text;
        return n;
    }
    function btn(text,action,cls='') {
        const b=node('button','lp-btn '+cls,text);
        b.type='button';
        b.onclick=action;
        return b;
    }
    function reset(account) {
        version++;
        user=account;
        root.replaceChildren();
    }
    function item(row) {
        const box=node('div','lp-bar lp-item');
        const title=node('div');
        const link=DynamicQR.middle(row);
        let count;
        try { count=LinkPage.decode(row.target).links.length+' ปุ่ม'; }
        catch { count='อ่านข้อมูลไม่ได้'; }
        title.append(node('strong','',row.title),node('p','lp-muted',
            [DynamicQR.stateOf(row),count,'เปิด '+row.scans+' ครั้ง',row.owner?.display_name].filter(Boolean).join(' · ')));
        const actions=node('div','lp-actions');
        const open=node('a','lp-btn','เปิดหน้า ↗');
        open.href=link;
        open.target='_blank';
        open.rel='noopener noreferrer';
        actions.append(open,btn('คัดลอกลิงก์',async()=>{
            try { await navigator.clipboard.writeText(link); Toast.fire({icon:'success',title:'คัดลอกแล้ว'}); }
            catch { window.prompt('คัดลอกลิงก์นี้',link); }
        }),btn('แก้ไข',()=>edit(row)),btn('สร้าง QR',()=>DynamicQR.show(row),'lp-primary'));
        if (user.admin || row.member_id===user.id) {
            const remove=btn('ลบ',()=>removePage(row,remove),'lp-error');
            remove.setAttribute('aria-label','ลบหน้า '+row.title);
            actions.append(remove);
        }
        box.append(title,actions);
        return box;
    }
    async function removePage(row,button) {
        const account=user;
        const current=version;
        if (!account?.token) return;
        const answer=await Swal.fire({
            titleText:'ลบหน้า “'+row.title+'” หรือไม่?',
            text:'การลบมีผลถาวร ลิงก์และ QR ของหน้านี้จะเปิดไม่ได้',
            icon:'warning',
            showCancelButton:true,
            confirmButtonText:'ลบหน้า',
            cancelButtonText:'ยกเลิก',
            focusCancel:true
        });
        if (!answer.isConfirmed || account!==user || current!==version) return;
        button.disabled=true;
        try {
            const deleted=await LogoLibrary.request('/rest/v1/rpc/qr_delete_page',{
                method:'POST',token:account.token,body:{link:row.id}
            });
            if (account!==user || current!==version) return;
            if (deleted==='starred') {
                await Swal.fire('หน้านี้มี QR ที่ติดดาว','นำดาวออกจาก QR ก่อนลบหน้า','warning');
                return;
            }
            if (deleted!==true) throw Error();
            await list();
            if (account===user) Toast.fire({icon:'success',title:'ลบหน้าแล้ว'});
        } catch {
            if (account===user && current===version) {
                await Swal.fire('ลบหน้าไม่ได้','กรุณาโหลดรายการแล้วลองใหม่','error');
            }
        } finally {
            button.disabled=false;
        }
    }
    async function list(saved) {
        if (!user?.token) return;
        const id=++version;
        const bar=node('div','lp-bar');
        bar.append(node('h2','','Smart Link Page'),btn('+ สร้างหน้าใหม่',()=>edit(),'lp-primary'));
        const status=node('p','lp-muted','กำลังโหลด…');
        const rows=node('div');
        root.replaceChildren(bar,status,rows);
        if (saved) rows.append(item(saved));
        try {
            const pages=(await DynamicQR.records()).filter(r=>LinkPage.is(r.target));
            if (id!==version) return;
            status.textContent=pages.length ? (user.admin?'ทุกบัญชี':'หน้าของฉัน')+' · '+pages.length+' หน้า' :
                'รวมลิงก์ลงทะเบียน เอกสาร และแบบประเมินไว้ใน QR เดียว เริ่มจาก “สร้างหน้าใหม่”';
            if (saved) pages.sort((a,b)=>Number(b.id===saved.id)-Number(a.id===saved.id));
            rows.replaceChildren(...pages.map(item));
        } catch {
            if (id===version) status.replaceChildren('โหลดรายการไม่ได้ ',btn('ลองใหม่',()=>list()));
        }
    }
    function edit(row) {
        if (!user?.token) return;
        let data;
        try {
            data=row?LinkPage.decode(row.target):{title:'',desc:'',theme:'jade',links:[{label:'',url:''},{label:'',url:''}]};
        } catch { return Swal.fire('อ่านข้อมูลหน้าไม่ได้'); }
        switchTab('pages');
        const id=++version;
        root.innerHTML='<div class="lp-layout"><form class="lp-form">'+
            '<div class="lp-bar"><h2></h2><button type="button" class="lp-btn lp-back">กลับไปที่รายการ</button></div>'+
            '<p class="lp-muted">ทุกคนที่มีลิงก์เปิดดูได้โดยไม่ต้องเข้าสู่ระบบ แก้ไขภายหลังได้โดยใช้ QR เดิม</p>'+
            '<label>ชื่อหน้า<input name="heading" required maxlength="120" placeholder="เช่น งานประชุมประจำปี"></label>'+
            '<label>คำอธิบาย (ไม่บังคับ)<textarea rows="2" name="description" maxlength="300"></textarea></label>'+
            '<label>สีประจำหน้า<select name="theme"><option value="jade">เขียวมรกต</option><option value="blue">น้ำเงิน</option><option value="plum">ม่วง</option></select></label>'+
            '<div class="lp-bar"><strong>ปุ่มลิงก์</strong><button type="button" class="lp-btn lp-add"></button></div>'+
            '<div class="lp-fields"></div><label class="lp-active"><input type="checkbox" name="enabled"> เปิดใช้งานหน้า</label>'+
            '<p role="alert" class="lp-error"></p><button class="lp-btn lp-primary" type="submit">บันทึกหน้า</button></form>'+
            '<aside><strong>ตัวอย่างบนมือถือ</strong><div class="lp-preview"></div></aside></div>';
        const find=s=>root.querySelector(s);
        const form=find('form'), {heading,description,theme,enabled}=form.elements;
        const fields=find('.lp-fields'), add=find('.lp-add'), preview=find('.lp-preview'), error=find('.lp-error');
        find('h2').textContent=row?'แก้ไข Smart Link Page':'สร้าง Smart Link Page';
        find('.lp-back').onclick=()=>list();
        heading.value=data.title;
        description.value=data.desc;
        theme.value=data.theme;
        enabled.checked=row?.active ?? true;
        if (!row) find('.lp-active').hidden=true;
        function update() {
            data.title=heading.value.trim();
            data.desc=description.value.trim();
            data.theme=theme.value;
            preview.replaceChildren(LinkPage.render(data,true));
            error.textContent='';
        }
        function draw() {
            fields.replaceChildren();
            const links=data.links;
            add.disabled=links.length>=LinkPage.limit;
            add.textContent='+ เพิ่มลิงก์ ('+links.length+'/'+LinkPage.limit+')';
            links.forEach((entry,i)=>{
                const box=node('div','lp-field');
                const move=delta=>{
                    links.splice(i,1);
                    links.splice(i+delta,0,entry);
                    draw();
                };
                const bar=node('div','lp-actions');
                const up=btn('↑',()=>move(-1)),down=btn('↓',()=>move(1));
                up.title='เลื่อนขึ้น'; down.title='เลื่อนลง';
                up.disabled=i===0; down.disabled=i===links.length-1;
                const remove=btn('ลบ',()=>{links.splice(i,1);draw();},'lp-error');
                remove.disabled=links.length===1;
                bar.append(node('strong','','ปุ่มที่ '+(i+1)),up,down,remove);
                box.append(bar);
                for (const key of ['label','url']) {
                    const field=node('input');
                    field.required=true;
                    field.value=entry[key];
                    field.placeholder=key==='label'?'ชื่อปุ่ม เช่น ลงทะเบียน':'https://example.com';
                    field.setAttribute('aria-label',key==='label'?'ชื่อปุ่ม '+(i+1):'URL ปุ่ม '+(i+1));
                    if (key==='label') field.maxLength=80;
                    else field.type='url';
                    field.oninput=()=>{ entry[key]=field.value.trim(); };
                    box.append(field);
                }
                fields.append(box);
            });
            update();
        }
        add.onclick=()=>{ data.links.push({label:'',url:''}); draw(); fields.lastChild.querySelector('input').focus(); };
        form.oninput=update;
        form.onchange=update;
        draw();
        form.onsubmit=async e=>{
            e.preventDefault();
            update();
            data.links.forEach((l,i)=>{
                const [label,url]=fields.children[i].querySelectorAll('input');
                l.label=label.value.trim(); l.url=url.value.trim();
            });
            const bad=data.links.findIndex(l=>!LinkPage.valid(l.url));
            if (bad>=0) {
                error.textContent='ปุ่มที่ '+(bad+1)+' กรุณาใช้ URL เว็บไซต์ปลายทางโดยตรงที่ขึ้นต้นด้วย https:// หรือ http://';
                fields.children[bad].lastChild.focus();
                return;
            }
            let target;
            try { target=LinkPage.encode(data); }
            catch (ex) { error.textContent=ex.message; return; }
            const body={title:data.title,target};
            if (row) body.active=enabled.checked;
            else body.member_id=user.id;
            const submit=form.querySelector('[type=submit]');
            submit.disabled=true;
            try {
                const saved=await DynamicQR.write(row,body);
                if (id!==version) return;
                list(saved);
                root.scrollIntoView({block:'start'});
                Toast.fire({icon:'success',title:'บันทึกหน้าแล้ว'});
            } catch {
                error.textContent='บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อและเข้าสู่ระบบอีกครั้ง';
                submit.disabled=false;
            }
        };
        root.scrollIntoView({block:'start'});
    }
    return {reset,edit,list};
})();
