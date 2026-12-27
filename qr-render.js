'use strict';

// A shared integer grid drives both Canvas and SVG. No pixels come from the preview.
const QRRender = (() => {
    const sizes = [300, 600, 900, 1200];
    qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];

    function encode(data, logo) {
        const matrix = qrcode(0, logo ? 'H' : 'M');
        matrix.addData(data, 'Byte');
        try { matrix.make(); }
        catch { throw new Error('ข้อมูลยาวเกินไป กรุณาลดความยาวข้อมูล'); }
        return matrix;
    }

    function image(src) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('อ่านภาพไม่ได้ กรุณาใช้ PNG หรือ SVG ที่มีภาพในตัว'));
            img.src = src;
        });
    }

    // Keep the original SVG as an isolated image. Read the viewBox for logos without intrinsic dimensions.
    async function logoSource(src) {
        if (!src) return null;
        if (!/^data:image\/[\w.+-]+;base64,[a-zA-Z0-9+/=]+$/i.test(src)) throw new Error('ไฟล์โลโก้ไม่ถูกต้อง');
        const img = await image(src);
        let ratio = img.naturalWidth / img.naturalHeight;
        const vector = src.startsWith('data:image/svg+xml;');
        if (vector) {
            const bytes = Uint8Array.from(atob(src.split(',')[1]), c => c.charCodeAt(0));
            const root = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'image/svg+xml').documentElement;
            const vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
            if (vb[2] > 0 && vb[3] > 0 && (!root.hasAttribute('width') || !root.hasAttribute('height'))) ratio = vb[2] / vb[3];
        }
        if (!(ratio > 0 && Number.isFinite(ratio))) throw new Error('ไม่พบขนาดภาพโลโก้');
        return {src, img, ratio, vector};
    }

    function box(x, y, w, h, r = 0) {
        if (!r) return 'M'+x+' '+y+'h'+w+'v'+h+'h-'+w+'Z';
        const arc = 'a'+r+' '+r+' 0 0 1 ';
        return 'M'+(x+r)+' '+y+'h'+(w-2*r)+arc+r+' '+r+'v'+(h-2*r)+arc+(-r)+' '+r+
            'h'+(2*r-w)+arc+(-r)+' '+(-r)+'v'+(2*r-h)+arc+r+' '+(-r)+'Z';
    }

    function layout(matrix, options, logo, size) {
        const n = matrix.getModuleCount();
        const font = Math.round(size * ({small:0.038,medium:0.052,large:0.068}[options.captionSize] || 0.052));
        const captionHeight = options.caption ? Math.ceil(font * 1.7) : 0;
        const area = size - captionHeight;
        // Round down to whole pixels for every module, leaving the remainder at the edges.
        const pitch = options.border === 'thin' ? Math.floor(area * 0.96 / n) : Math.floor(area / (n + 8));
        if (pitch < 1) throw new Error('กรุณาเลือกขนาดไฟล์ใหญ่ขึ้น');
        const width = n * pitch;
        const x0 = Math.floor((size-width)/2), y0 = Math.floor((area-width)/2);
        const paths = [];
        const finder = (x,y) => {
            for (const inset of [0,1,2]) {
                const side = (7-inset*2)*pitch;
                const r = options.corners === 'dot' ? side/2 : options.corners === 'square' ? 0 : [2.2,1.2,0.85][inset]*pitch;
                paths.push(box(x+inset*pitch,y+inset*pitch,side,side,r));
            }
        };
        finder(x0,y0);
        finder(x0+width-7*pitch,y0);
        finder(x0,y0+width-7*pitch);
        const dark = (x,y) => x>=0 && y>=0 && x<n && y<n && matrix.isDark(y,x);
        for (let y=0;y<n;y++) {
            for (let x=0;x<n;x++) {
                if ((y<7 && (x<7 || x>=n-7)) || (y>=n-7 && x<7) || !dark(x,y)) continue;
                const px=x0+x*pitch, py=y0+y*pitch;
                const square = pitch < 3 || options.dots === 'square';
                const r = square ? 0 : options.dots === 'rounded' ? Math.round(pitch*0.25) : pitch/2;
                // Round only exposed corners so joined modules have no seams.
                if (!r || options.dots === 'dots') {
                    paths.push(box(px,py,pitch,pitch,r));
                    continue;
                }
                const top=!dark(x,y-1), bottom=!dark(x,y+1), left=!dark(x-1,y), right=!dark(x+1,y);
                const tl=top&&left?r:0, tr=top&&right?r:0, br=bottom&&right?r:0, bl=bottom&&left?r:0;
                const X=px+pitch,Y=py+pitch;
                paths.push('M'+(px+tl)+' '+py+'H'+(X-tr)+(tr?'Q'+X+' '+py+' '+X+' '+(py+tr):'')+
                    'V'+(Y-br)+(br?'Q'+X+' '+Y+' '+(X-br)+' '+Y:'')+
                    'H'+(px+bl)+(bl?'Q'+px+' '+Y+' '+px+' '+(Y-bl):'')+
                    'V'+(py+tl)+(tl?'Q'+px+' '+py+' '+(px+tl)+' '+py:'')+'Z');
            }
        }
        let mark;
        if (logo) {
            const longest = Math.max(1,Math.round(Math.min(size * options.logoSize, width * 0.30)));
            const w = Math.max(1,Math.round(longest*Math.min(1,logo.ratio)));
            const h = Math.max(1,Math.round(longest/Math.max(1,logo.ratio)));
            const x = x0+Math.floor((width-w)/2), y = y0+Math.floor((width-h)/2);
            const gap = Math.max(1,Math.round(pitch*0.35));
            const snap = (a,origin,fn) => origin+fn((a-origin)/pitch)*pitch;
            const left=snap(x-gap,x0,Math.floor), top=snap(y-gap,y0,Math.floor);
            mark = {x,y,w,h,clear:[left,top,snap(x+w+gap,x0,Math.ceil)-left,snap(y+h+gap,y0,Math.ceil)-top]};
        }
        return {size, pitch, x0, y0, path:paths.join(''), mark, font, baseline:area+Math.round(font*1.12)};
    }

    const escape = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    function render(matrix, options, logo, size) {
        const grid = layout(matrix,options,logo,size);
        const {path,mark,baseline} = grid;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = options.light;
        ctx.fillRect(0,0,size,size);
        ctx.fillStyle = options.dark;
        ctx.fill(new Path2D(path),'evenodd');
        let svg = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+size+'" height="'+size+'" viewBox="0 0 '+size+' '+size+'">'+
            '<rect width="100%" height="100%" fill="'+options.light+'"/><path fill="'+options.dark+'" fill-rule="evenodd" d="'+path+'"/>';
        if (mark) {
            const {x,y,w,h,clear} = mark;
            ctx.fillStyle = options.light;
            ctx.fillRect(...clear);
            ctx.save();
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(logo.img,x,y,w,h);
            ctx.restore();
            svg += '<path fill="'+options.light+'" d="'+box(...clear)+'"/>'+
                '<image x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" preserveAspectRatio="xMidYMid meet" xlink:href="'+logo.src+'"/>';
        }
        if (options.caption) {
            let font = grid.font;
            ctx.font = 'bold '+font+'px Sarabun, sans-serif';
            const limit = size*0.94;
            font = Math.min(font, Math.max(1,Math.floor(font*limit/ctx.measureText(options.caption).width)));
            ctx.font = 'bold '+font+'px Sarabun, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = options.captionColor;
            ctx.fillText(options.caption,size/2,baseline,limit);
            svg += '<text x="50%" y="'+baseline+'" font-size="'+font+'" text-anchor="middle" font-weight="bold" font-family="Sarabun,sans-serif" fill="'+options.captionColor+'">'+escape(options.caption)+'</text>';
        }
        return {canvas, svg:svg+'</svg>',grid};
    }

    function scan(canvas, data) {
        const {width,height} = canvas;
        // Camera framing varies. Only the decoder sees these smaller copies.
        for (const side of [...new Set([Math.min(600,width),width,Math.min(360,width)])]) {
            let ctx = canvas.getContext('2d');
            if (side !== width) {
                const probe = document.createElement('canvas');
                probe.width = probe.height = side;
                ctx = probe.getContext('2d');
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(canvas,0,0,side,side);
            }
            const pixels = ctx.getImageData(0,0,side,side);
            if (jsQR(pixels.data,side,side)?.data === data) return true;
        }
        return false;
    }
    async function files(result, data) {
        const {canvas,svg} = result;
        const png = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
        if (!png || png.type !== 'image/png') throw new Error('สร้าง PNG ไม่สำเร็จ');
        const vector = new Blob([svg],{type:'image/svg+xml;charset=utf-8'});
        return {png,svg:vector,verified:scan(canvas,data)};
    }
    return {sizes, encode, logoSource, render, files, scan};
})();
