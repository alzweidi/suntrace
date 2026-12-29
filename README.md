# suntrace

a solar investigation starts with a month of reported output. compare it with three earlier years of sunlight and generation, then look at how nearby sites performed.

the worked examples use fictional sites. the map and calculations run offline.

## run locally

from the project root, with python 3.11 or later and node 22, run

```sh
python3 -B -m unittest discover -s tests
node --test tests/*.test.mjs
npm install --no-save --no-package-lock esbuild@0.28.1
python3 -B -m src.portfolio
```

open [the offline investigation](portfolio/Suntrace.html) after building. start with july at copper finch, then compare the first and third sites. one has a persistent shortfall and the other needs its zero readings checked first.

## licence

see the [evaluation and non-commercial research licence](LICENSE). commercial use requires a separate paid agreement. the font, icons and map retain their own terms.
