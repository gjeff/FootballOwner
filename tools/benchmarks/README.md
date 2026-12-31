# Progress benchmarks

What the Progress screen calls "average": leagues the game played on its own, distilled into
`src/data/benchmarks.json`. Run them again after a change that moves money or popularity.

    npx vite build -c tools/benchmarks/vite.config.mjs --ssr tools/benchmarks/play.ts --outDir /tmp/bench
    mkdir /tmp/played
    node /tmp/bench/play.js 1966 existing 1 30 /tmp/played     # start year, new|existing, seed, years, folder
    python3 tools/benchmarks/distill.py /tmp/played

Play several seeds for each start (both `new` and `existing` where the year has both). A modern
league takes 30 to 50 seconds a year; 1890 takes two.
