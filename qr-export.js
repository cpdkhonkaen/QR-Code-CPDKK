'use strict';

const QRExport = (() => {
    const el = id => document.getElementById(id);
    const preview = el('qr-code-wrapper');
    const dimensions = el('export-dimensions'), status = el('export-status');
    const buttons = document.querySelectorAll('[data-export]');
    let size = 600, version = 0, timer, prepared, logoCache;

    function options() {
        return {
            light:el('qrColorLight').value, dark:el('qrColorDark').value,
            dots:el('dotsType').value, corners:el('cornersType').value, border:el('qr-border').value,
            logoSize:Number(el('logoSize').value), caption:el('qrCaption').value.trim(),
            captionColor:el('qrCaptionColor').value, captionSize:el('qrCaptionSize').value
        };
    }

    function choose(value) {
        if (!QRRender.sizes.includes(Number(value))) return;
        size = Number(value);
        for (const button of document.querySelectorAll('.qr-size-btn')) {
            const active = Number(button.dataset.size) === size;
            button.setAttribute('aria-pressed', String(active));
            for (const token of ['active-size','theme-border','theme-bg-soft','theme-text-solid']) {
                button.classList.toggle(token,active);
            }
        }
        update();
    }

    const weight = blob => blob.size < 1e6 ? (blob.size/1000).toFixed(1)+' KB' : (blob.size/1e6).toFixed(2)+' MB';

    function update() {
        const id = ++version;
        clearTimeout(timer);
        prepared = null;
        const data = getQRData();
        const config = options();
        const source = uploadedLogo;
        const resolution = size;
        dimensions.textContent = 'ไฟล์จริง '+size+' × '+size+' px';
        status.textContent = data ? 'กำลังเตรียมไฟล์…' : 'กรอกข้อมูลเพื่อดูขนาดไฟล์';
        status.classList.remove('text-amber-800');
        buttons.forEach(b => b.disabled = true);
        el('qr-empty-state').classList.toggle('hidden',!!data);
        el('tracking-notice').classList.toggle('hidden',!(data && el('setting-tracking')?.checked));
        if (!source) logoCache = null;
        if (!data) { preview.replaceChildren(); return; }
        timer = setTimeout(async () => {
            try {
                if (source && logoCache?.src !== source) {
                    const img = await QRRender.logoSource(source);
                    if (version !== id) return;
                    logoCache = img;
                }
                const logo = logoCache;
                const matrix = QRRender.encode(data, !!logo);
                if (config.caption && document.fonts) await document.fonts.load('bold 16px Sarabun');
                if (id !== version) return;
                // The screen and the downloaded image have independent module grids.
                const display = QRRender.render(matrix,config,logo,300);
                const img = new Image();
                img.alt = 'พรีวิว QR Code';
                img.src = URL.createObjectURL(new Blob([display.svg],{type:'image/svg+xml'}));
                img.onload = img.onerror = () => URL.revokeObjectURL(img.src);
                preview.replaceChildren(img);
                const output = QRRender.render(matrix,config,logo,resolution);
                const files = await QRRender.files(output,data);
                if (version !== id) return;
                prepared = {...files,data,config,source,resolution};
                status.textContent = 'PNG '+weight(files.png)+' · SVG '+weight(files.svg)+' · '+
                    (files.verified ? 'ตรวจสแกนผ่าน' : 'อ่าน QR ไม่ได้ ลองลดโลโก้หรือเพิ่มความต่างของสี');
                status.classList.toggle('text-amber-800',!files.verified);
                buttons.forEach(b => b.disabled = false);
            } catch (err) {
                if (id !== version) return;
                preview.replaceChildren();
                status.textContent = err.message || 'สร้างไฟล์ไม่ได้ กรุณาตรวจข้อมูล';
                status.classList.add('text-amber-800');
            }
        },120);
    }

    function download(ext, drive = false) {
        const job = prepared;
        if (!job || job.data !== getQRData() || job.source !== uploadedLogo ||
            JSON.stringify(job.config) !== JSON.stringify(options())) {
            update();
            return Toast.fire({icon:'info', title:'กรุณารอเตรียมไฟล์แล้วกดอีกครั้ง'});
        }
        const qrName = el('qr-name').value.trim();
        const group = el('work-group').value;
        if (drive && !qrName) {
            el('qr-name').focus();
            return Swal.fire('กรุณากรอกชื่อ QR Code ก่อนบันทึก');
        }
        if (!job.verified && !confirm('ระบบอ่าน QR นี้ไม่สำเร็จ แนะนำให้ลดโลโก้หรือปรับสี ยังต้องการดาวน์โหลดหรือไม่?')) return;
        const kind = currentType;
        let entry = !drive && typeof QrHistory !== 'undefined' && QrHistory.snapshot(ext,job.data);
        if (entry && kind === 'wifi' && !confirm('ภาพนี้มีข้อมูลเข้าใช้ Wi-Fi ต้องการเก็บในประวัติด้วยไหม? กดยกเลิกเพื่อดาวน์โหลดอย่างเดียว')) entry = null;
        // Keep the actual download synchronous with the user gesture on mobile.
        const link = document.createElement('a');
        link.href = URL.createObjectURL(job[ext]);
        link.download = 'QR_'+job.resolution+'px_'+Date.now()+'.'+ext;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href),60000);
        if (entry) return QrHistory.save(entry,readLogo(job.png));
        if (!drive) return Toast.fire({icon:'success',title:'ดาวน์โหลด '+ext.toUpperCase()+' '+job.resolution+' × '+job.resolution+' px'});
        Swal.fire({title:'กำลังบันทึกลง Drive...',allowOutsideClick:false,didOpen:() => Swal.showLoading()});
        readLogo(job.png).then(dataUrl => {
            google.script.run.withSuccessHandler(() => {
                Swal.close();
                Toast.fire({icon:'success',title:'ดาวน์โหลด PNG + เซฟ Drive สำเร็จ!'});
                loadStats();
            }).withFailureHandler(err => Swal.fire('ข้อผิดพลาด Drive',err.message || err,'error'))
              .uploadToDriveAndTrack(dataUrl,job.data,kind,group,qrName);
        }).catch(() => Swal.fire('ไม่สามารถบันทึกไฟล์ลง Drive ได้'));
    }
    return {choose,update,download};
})();
