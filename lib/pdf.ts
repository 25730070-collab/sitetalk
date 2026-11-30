// 최소 PDF 작성기 — A4 페이지마다 JPEG 이미지를 한 장씩 넣는다(한글 글꼴 문제 없이 렌더링 그대로 보존).
export interface PdfPage {
  jpeg: Uint8Array;
  width: number;
  height: number;
}

const enc = new TextEncoder();

export function makePdf(pages: PdfPage[], title = 'SITETALK Report'): Blob {
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let pos = 0;
  const push = (b: Uint8Array | string) => {
    const u = typeof b === 'string' ? enc.encode(b) : b;
    chunks.push(u);
    pos += u.length;
  };
  const obj = (n: number, body: (string | Uint8Array)[]) => {
    offsets[n] = pos;
    push(`${n} 0 obj\n`);
    body.forEach(push);
    push('\nendobj\n');
  };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const W = 595.28;
  const H = 841.89;
  const kids = pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ');
  obj(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
  obj(2, [`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`]);
  obj(3, [`<< /Title (${title.replace(/[()\\]/g, '')}) /Producer (SITETALK demo) /Creator (SITETALK) >>`]);
  pages.forEach((p, i) => {
    const pageN = 4 + i * 3;
    const contentN = pageN + 1;
    const imgN = pageN + 2;
    obj(pageN, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im${i} ${imgN} 0 R >> >> /Contents ${contentN} 0 R >>`]);
    const content = `q ${W} 0 0 ${H} 0 0 cm /Im${i} Do Q`;
    obj(contentN, [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`]);
    obj(imgN, [
      `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`,
      p.jpeg,
      '\nendstream',
    ]);
  });
  const total = 4 + pages.length * 3;
  const xref = pos;
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let n = 1; n < total; n++) x += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  push(x);
  push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

export function canvasToPage(c: HTMLCanvasElement, quality = 0.9): PdfPage {
  const url = c.toDataURL('image/jpeg', quality);
  const bin = atob(url.split(',')[1]);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return { jpeg: u, width: c.width, height: c.height };
}
