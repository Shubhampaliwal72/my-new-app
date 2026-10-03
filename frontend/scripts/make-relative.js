const fs = require('fs');
const path = require('path');

const outDir = path.resolve(__dirname, '../out');

function processDir(dir) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      processDir(fullPath);
    } else if (entry.isFile()) {
      if (entry.name.endsWith('.html')) {
        let content = fs.readFileSync(fullPath, 'utf8');
        let modified = false;

        // Replace absolute /_next/ with relative ./_next/
        if (content.includes('href="/_next/')) {
          content = content.replace(/href="\/_next\//g, 'href="./_next/');
          modified = true;
        }
        if (content.includes('src="/_next/')) {
          content = content.replace(/src="\/_next\//g, 'src="./_next/');
          modified = true;
        }
        if (content.includes('"/_next/')) {
          content = content.replace(/"\/_next\//g, '"./_next/');
          modified = true;
        }

        if (modified) {
          fs.writeFileSync(fullPath, content, 'utf8');
          console.log(`[make-relative] Adjusted asset links in: ${path.relative(outDir, fullPath)}`);
        }
      } else if (entry.name.endsWith('.js') && dir.includes(path.join('_next', 'static', 'chunks'))) {
        let content = fs.readFileSync(fullPath, 'utf8');
        // Replace webpack public path "/_next/" with "./_next/" for dynamic chunk imports
        if (content.includes('"/_next/"')) {
          content = content.replace(/"\/_next\/"/g, '"./_next/"');
          fs.writeFileSync(fullPath, content, 'utf8');
          console.log(`[make-relative] Adjusted webpack public path in: ${path.relative(outDir, fullPath)}`);
        }
      }
    }
  }
}

console.log('[make-relative] Scanning frontend/out for absolute /_next/ paths...');
processDir(outDir);
console.log('[make-relative] Done! All assets are now relative (./_next/...) for file:// protocol compatibility.');
