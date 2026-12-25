@echo off
node -e "require('fs').writeFileSync(process.argv[1], String(process.pid)); setTimeout(()=>{}, 60000)" "C:\Users\josho\Conductor\Beta-0.2A\evidence\evidence\sentinel-test\descendant.pid"
