const fs = require('fs');
const path = require('path');

function sweep(dir) {
    if (!fs.existsSync(dir)) return;
    const files = fs.readdirSync(dir);
    for (const file of files) {
        const full = path.join(dir, file);
        if (fs.statSync(full).isDirectory()) sweep(full);
        else if (full.endsWith('.js') || full.endsWith('.ts')) {
            let content = fs.readFileSync(full, 'utf8');
            let modified = false;

            // Handle: const name = world.getDimension("...");
            let newContent = content.replace(/^([ \t]*)(export\s+)?(?:const|let|var)\s+([a-zA-Z0-9_]+)\s*=\s*(world\.getDimension\([^)]+\))\s*;/gm, (match, indent, p1, p2, p3) => {
                return `${indent}${p1 || ''}let ${p2}; system.run(() => { ${p2} = ${p3}; });`;
            });
            if (newContent !== content) { modified = true; content = newContent; }

            // Handle: const name = world.getDynamicProperty("...");
            newContent = content.replace(/^([ \t]*)(export\s+)?(?:const|let|var)\s+([a-zA-Z0-9_]+)\s*=\s*(world\.getDynamicProperty\([^)]+\))\s*;/gm, (match, indent, p1, p2, p3) => {
                return `${indent}${p1 || ''}let ${p2}; system.run(() => { ${p2} = ${p3}; });`;
            });
            if (newContent !== content) { modified = true; content = newContent; }

            // Handle standalone: world.setDynamicProperty("...", ...);
            newContent = content.replace(/^([ \t]*)(world\.setDynamicProperty\([^)]+\))\s*;/gm, (match, indent, p1) => {
                return `${indent}system.run(() => { ${p1}; });`;
            });
            if (newContent !== content) { modified = true; content = newContent; }

            // Replace .isValid() with .isValid
            newContent = content.replace(/\.isValid\(\)/g, '.isValid');
            if (newContent !== content) { modified = true; content = newContent; }

            if (modified) {
                fs.writeFileSync(full, content);
                console.log('Swept: ' + full);
            }
        }
    }
}
sweep('../Decayed-Reality/src');
sweep('../Twilight/src');
sweep('../mirage-framework/src');
