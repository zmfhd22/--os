// index.html(원본)을 서버용으로 변환합니다. (보통 직접 실행할 필요 없음)
const fs=require('fs');const src=process.argv[2]||'index.source.html';
let s=fs.readFileSync(src,'utf8');
s=s.replace('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js','/vendor/html2canvas.min.js')
 .replace('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js','/vendor/jspdf.umd.min.js')
 .replace('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js','/vendor/pdf-lib.min.js')
 .replace('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js','/vendor/xlsx.full.min.js').replace('https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js','/vendor/exceljs.min.js');
s=s.replace('<script>','<script src="/shim.js"></script>\n<script>');
fs.writeFileSync('public/index.html',s);console.log('ok');
