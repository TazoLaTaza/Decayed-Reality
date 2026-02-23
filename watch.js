const esbuild = require('esbuild');
const { spawn } = require('child_process');
const path = require('path');

function runDeploy() {
    console.log('Running deploy.py...');
    const deploy = spawn('python', ['deploy.py'], { stdio: 'inherit' });
    deploy.on('close', (code) => {
        if (code !== 0) {
            console.error(`deploy.py exited with code ${code}`);
        }
    });
}

async function watch() {
    let ctx = await esbuild.context({
        entryPoints: ['Decayed_Reality_BP/src/main.js'],
        bundle: true,
        format: 'esm',
        target: 'es2020',
        outfile: 'Decayed_Reality_BP/scripts/main.js',
        external: [
            '@minecraft/server',
            '@minecraft/server-ui',
            '@minecraft/server-admin',
            '@minecraft/server-gametest',
            '@minecraft/server-net',
            '@minecraft/server-editor',
            '@minecraft/common'
        ],
        plugins: [{
            name: 'on-rebuild',
            setup(build) {
                build.onEnd(result => {
                    console.log(`build ended with ${result.errors.length} errors`);
                    if (result.errors.length === 0) {
                        runDeploy();
                    }
                });
            },
        }],
    });

    await ctx.watch();
    console.log('Watching for changes...');
}

watch();
