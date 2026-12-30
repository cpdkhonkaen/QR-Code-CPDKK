'use strict';

window.QRScanner = (() => {
    const get = id => document.getElementById('scan-' + id);
    const panel = document.getElementById('section-scan');
    const video = get('video'), image = get('image'), file = get('file');
    const stage = get('stage'), status = get('status'), output = get('text'), link = get('open');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', {willReadFrequently:true});
    let stream, timer, generation = 0, cameraOn = false, facing = 'environment', imageUrl;

    function message(text, error = false, success = false) {
        status.dataset.success = String(success);
        status.dataset.error = String(error);
        status.textContent = text;
    }

    function stop() {
        generation++;
        clearTimeout(timer);
        if (stream) stream.getTracks().forEach(track => track.stop());
        stream = null;
        video.pause();
        video.srcObject = null;
        video.hidden = get('flip').hidden = true;
        get('camera-label').textContent = 'เปิดกล้อง';
        get('pick').hidden = !image.hidden;
        canvas.width = canvas.height = 0;
        if (cameraOn) message('ปิดกล้องแล้ว');
        cameraOn = false;
    }

    function reset() {
        stop();
        if (imageUrl) URL.revokeObjectURL(imageUrl);
        imageUrl = null;
        image.removeAttribute('src');
        image.hidden = get('result').hidden = link.hidden = true;
        get('pick').hidden = false;
        output.value = file.value = '';
        link.removeAttribute('href');
        message('');
    }

    function found(text) {
        stop();
        output.value = text;
        get('result').hidden = false;
        const value = text.trim();
        const warning = get('warning');
        warning.hidden = true;
        link.hidden = true;
        link.removeAttribute('href');
        if (/^https?:\/\//i.test(value) && !/[\s\\]/.test(value)) {
            try {
                const url = new URL(value);
                warning.hidden=false;
                if (Workspace.safe(value)) {
                    warning.textContent = 'ปลายทาง '+url.hostname+' • ตรวจชื่อเว็บไซต์ก่อนเปิด และอย่ากรอกรหัสผ่านหรือ OTP หากไม่แน่ใจ';
                    link.href = url.href;
                    link.hidden = false;
                } else warning.textContent='ลิงก์นี้ไม่ผ่านการตรวจเบื้องต้น ระบบจึงปิดปุ่มเปิดลิงก์';
            } catch { /* Invalid URLs are displayed as plain text. */ }
        }
        message('สแกนสำเร็จแล้ว', false, true);
        window.Toast?.fire({icon:'success', title:status.textContent, position:'top', timer:1800});
        get('result').scrollIntoView({block:'nearest'});
    }

    function decode(source, width, height, limit, zoom = 1) {
        const scale = Math.min(limit / Math.max(width,height), zoom);
        const w = Math.max(1,Math.round(width * scale));
        const h = Math.max(1,Math.round(height * scale));
        const pad = Math.ceil(Math.min(w,h) * 0.05);
        if (canvas.width !== w+2*pad) canvas.width = w+2*pad;
        if (canvas.height !== h+2*pad) canvas.height = h+2*pad;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(source,pad,pad,w,h);
        const pixels = ctx.getImageData(0,0,canvas.width,canvas.height);
        return jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'})?.data;
    }

    async function camera() {
        if (!QrSession.account?.token) return;
        reset();
        if (!navigator.mediaDevices?.getUserMedia) {
            return message('เบราว์เซอร์นี้เปิดกล้องไม่ได้ ลองใช้ Chrome หรือ Safari ผ่าน HTTPS หรือเลือกภาพแทน',true);
        }
        const id = generation;
        cameraOn = true;
        get('camera-label').textContent = 'ปิดกล้อง';
        message('โปรดอนุญาตให้เว็บไซต์ใช้กล้อง');
        try {
            const media = await navigator.mediaDevices.getUserMedia({
                video:{facingMode:{ideal:facing},width:{ideal:1280},height:{ideal:720}},audio:false
            });
            if (id !== generation || document.hidden) {
                media.getTracks().forEach(track=>track.stop());
                if (id === generation) stop();
                return;
            }
            stream = media;
            stream.getVideoTracks()[0].onended = () => { if (id === generation) stop(); };
            get('pick').hidden = true;
            video.hidden = false;
            video.muted = true;
            video.srcObject = stream;
            await video.play();
            if (id !== generation) return;
            get('flip').hidden = false;
            message('เล็งให้เห็น QR ครบทั้งสี่มุม แล้วถือกล้องให้นิ่ง');
            function frame() {
                if (id !== generation) return;
                if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
                    try {
                        const text = decode(video,video.videoWidth,video.videoHeight,900);
                        if (text) return found(text);
                    } catch {
                        stop();
                        return message('อ่านภาพจากกล้องไม่ได้ กรุณาลองอัปโหลดภาพแทน',true);
                    }
                }
                timer = setTimeout(frame,220);
            }
            frame();
        } catch (error) {
            if (id !== generation) return;
            stop();
            message(error.name === 'NotAllowedError' ?
                'ยังไม่ได้รับอนุญาตใช้กล้อง โปรดเปิดสิทธิ์กล้องในเบราว์เซอร์ หรืออัปโหลดภาพแทน' :
                'เปิดกล้องไม่ได้ กรุณาตรวจว่ากล้องพร้อมใช้งาน หรืออัปโหลดภาพแทน',true);
        }
    }

    async function scanFile(blob) {
        if (!QrSession.account?.token) return;
        if (!blob) return;
        reset();
        const id = generation;
        if (!blob.type.startsWith('image/')) return message('กรุณาเลือกไฟล์รูปภาพ',true);
        message('กำลังอ่านภาพ…');
        try {
            imageUrl = URL.createObjectURL(blob);
            image.src = imageUrl;
            await image.decode();
            if (id !== generation) return;
            image.hidden = false;
            get('pick').hidden = true;
            const w = image.naturalWidth, h = image.naturalHeight;
            if (!w || !h) throw Error();
            let text = decode(image,w,h,1200);
            if (!text && Math.max(w,h)>1200) text = decode(image,w,h,2400);
            if (!text && Math.max(w,h)<600) text = decode(image,w,h,1000,3);
            if (text) return found(text);
            message('ไม่พบ QR Code ลองตัดภาพให้เห็น QR ชัดขึ้นและครบทั้งสี่มุม',true);
        } catch {
            if (id === generation) message('อ่านภาพไม่ได้ ลองเลือกไฟล์ PNG หรือ JPG',true);
        } finally {
            if (id === generation) canvas.width = canvas.height = 0;
        }
    }

    get('camera').onclick = () => cameraOn ? stop() : camera();
    get('flip').onclick = () => {
        facing = facing === 'environment' ? 'user' : 'environment';
        camera();
    };
    get('pick').onclick = get('upload').onclick = () => {
        if (cameraOn) stop();
        file.click();
    };
    file.onchange = () => scanFile(file.files[0]);
    stage.ondragover = e => { e.preventDefault(); stage.classList.add('dragging'); };
    stage.ondragleave = () => stage.classList.remove('dragging');
    stage.ondrop = e => {
        e.preventDefault();
        stage.classList.remove('dragging');
        scanFile(e.dataTransfer.files[0]);
    };
    document.addEventListener('paste', e => {
        if (!panel.classList.contains('active') || document.querySelector('dialog[open]')) return;
        const pasted = Array.from(e.clipboardData?.files || []).find(f=>f.type.startsWith('image/'));
        if (pasted) { e.preventDefault(); scanFile(pasted); }
    });
    get('copy').onclick = async () => {
        try {
            await navigator.clipboard.writeText(output.value);
            message('คัดลอกข้อมูลแล้ว');
        } catch {
            output.focus();
            output.select();
            message('เลือกข้อมูลไว้แล้ว กดคัดลอกบนอุปกรณ์ได้เลย');
        }
    };
    get('clear').onclick = reset;
    document.addEventListener('visibilitychange', () => { if (document.hidden && cameraOn) stop(); });
    window.addEventListener('pagehide', reset);
    return {reset,stop};
})();
