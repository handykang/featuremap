# 성능 기준값

리팩터링 전(0.11.0, `68ba0e9`)에 잰 값입니다. 기준 빌드는 이 브랜치와 별개인 폴더에 받아 프로덕션으로 빌드한 것이라, 코드를 고친 뒤에도 같은 조건으로 다시 잴 수 있습니다.

## 환경

- Apple M4, 메모리 24GB, macOS(Darwin 25.5.0), Node 22.20.0
- Playwright Chromium, 새 헤드리스 모드, 1440×900 화면
- 지도: `tools/bench/large-map.mjs` 가 만드는 카드 300장(흐름 15개, 카드마다 실제 WebP 이미지)

## 방법

- 한 번에 하나만 재도록 측정용 잠금(`turn.py measure`) 안에서 돌립니다.
- 같은 일을 여러 번 하고 가운데 값과 (가장 작은 값–가장 큰 값)을 적습니다.
- 전후를 비교할 때는 `--repo before=<기준 폴더> --repo after=.` 로 번갈아 잽니다. 범위가 겹치면 "차이 없음"으로 적습니다.

```bash
node tools/bench/viewer.mjs --repo before=<기준 폴더> --work <임시 폴더> --prepare --runs 5 open open-file move drag use image
node tools/bench/cli.mjs --repo before=<기준 폴더> --work <임시 폴더> --runs 5
node tools/bench/site.mjs --repo before=<기준 폴더> --runs 5
```

## 뷰어 (5회)

### open, 300 cards

| metric | before |
|---|---|
| cards shown (ms) | 881 (867–919) |
| screens in view shown (ms) | 907 (895–971) |
| main thread work (ms) | 921 (906–979) |
| JS heap (MB) | 16.18 (16.17–16.19) |
| renderer memory (MB) | 148 (147–151) |
| GPU memory (MB) | 119 (109–128) |
| DOM nodes | 6980 (6978–6980) |

### open-file, 300 cards

| metric | before |
|---|---|
| cards shown (ms) | 1195 (1144–1275) |
| screens in view shown (ms) | 1218 (1160–1307) |
| main thread work (ms) | 1254 (1189–1340) |
| JS heap (MB) | 16.9 (16.89–16.9) |
| renderer memory (MB) | 156 (156–158) |
| GPU memory (MB) | 102 (87–129) |
| DOM nodes | 7283 (7283–7283) |

### move, 300 cards

| metric | before |
|---|---|
| pan: main thread per frame (ms) | 2.3 (1.89–3.31) |
| pan: p95 frame (ms) | 16.8 (16.7–16.8) |
| pan: frames over 25 ms (%) | 0 (0–0) |
| pan, whole map: main thread per frame (ms) | 3.03 (2.43–3.42) |
| pan, whole map: p95 frame (ms) | 16.7 (16.7–16.8) |
| pan, whole map: frames over 25 ms (%) | 0 (0–0) |
| zoom: main thread per frame (ms) | 6.1 (5.84–6.17) |
| zoom: p95 frame (ms) | 33.4 (33.3–33.4) |
| zoom: frames over 25 ms (%) | 8.33 (6.67–8.33) |

### drag, 300 cards

| metric | before |
|---|---|
| drag a card: main thread per frame (ms) | 4.02 (2.95–4.17) |
| drag a card: p95 frame (ms) | 16.7 (16.7–16.8) |
| drag a card: frames over 25 ms (%) | 0 (0–1.1) |
| drop a card (ms) | 725 (722–731) |

### use, 300 cards

| metric | before |
|---|---|
| open a card (ms) | 91.8 (79.7–96.9) |
| open search (ms) | 46.5 (37.7–65.3) |
| heap growth after 15 cards (MB) | 1.46 (1.45–1.64) |
| DOM growth after 15 cards (nodes) | 0 (0–215) |
| renderer memory after use (MB) | 280 (275–285) |
| GPU memory after use (MB) | 100 (100–141) |

### image, 300 cards

| metric | before |
|---|---|
| save a flow image (ms) | 1152 (971–1181) |
| peak memory while saving (MB) | 1677 (1659–1684) |
| image size (MB) | 16.14 (16.14–16.14) |

## CLI (5회)

### --version

| metric | before |
|---|---|
| time (ms) | 72.05 (71.82–103) |
| peak memory (MB) | 60.97 (60.73–61.28) |

### validate, example

| metric | before |
|---|---|
| time (ms) | 87.31 (86.71–87.73) |
| peak memory (MB) | 64.8 (64.53–65.09) |

### build, example

| metric | before |
|---|---|
| time (ms) | 97.6 (94.26–111) |
| peak memory (MB) | 64.2 (64.03–64.52) |

### validate, 300 cards

| metric | before |
|---|---|
| time (ms) | 93.05 (90.57–93.45) |
| peak memory (MB) | 70.31 (70.08–73.16) |

### query, 300 cards

| metric | before |
|---|---|
| time (ms) | 93.49 (92.34–94.28) |
| peak memory (MB) | 70.25 (69.97–73.64) |

### build, 300 cards

| metric | before |
|---|---|
| time (ms) | 197 (195–375) |
| peak memory (MB) | 75.81 (75.38–76.41) |

### build --reader, 300 cards

| metric | before |
|---|---|
| time (ms) | 225 (222–232) |
| peak memory (MB) | 130 (130–130) |

### build --single-file, 300 cards

| metric | before |
|---|---|
| time (ms) | 247 (245–258) |
| peak memory (MB) | 131 (131–132) |

## 사이트 (5회)

4G 정도의 느린 네트워크를 흉내 내고, 글꼴처럼 바깥에서 받는 파일도 실제로 받습니다. 휴대폰은 CPU 도 4배 느리게 합니다.

### /, desktop

| metric | before |
|---|---|
| first paint (ms) | 176 (164–176) |
| largest paint (ms) | 280 (264–280) |
| blocked time (ms) | 0 (0–0) |
| main thread work (ms) | 86.77 (80.43–117) |
| script transferred (KB) | 145 (145–145) |
| all transferred (KB) | 863 (863–863) |
| JS heap (MB) | 3.3 (3.3–3.3) |
| renderer memory (MB) | 88 (88–89) |

### /, phone

| metric | before |
|---|---|
| first paint (ms) | 264 (256–292) |
| largest paint (ms) | 372 (356–388) |
| blocked time (ms) | 9 (6–10) |
| main thread work (ms) | 294 (268–315) |
| script transferred (KB) | 145 (145–145) |
| all transferred (KB) | 638 (638–638) |
| JS heap (MB) | 3.25 (3.25–3.25) |
| renderer memory (MB) | 81 (80–82) |

### /demo/?lang=en, desktop

| metric | before |
|---|---|
| first paint (ms) | 536 (532–540) |
| largest paint (ms) | 1148 (1144–1160) |
| blocked time (ms) | 19 (18–21) |
| main thread work (ms) | 180 (178–206) |
| script transferred (KB) | 366 (366–366) |
| all transferred (KB) | 1464 (1464–1464) |
| JS heap (MB) | 6.28 (6.28–6.28) |
| renderer memory (MB) | 100 (99–102) |

### /demo/?lang=en, phone

| metric | before |
|---|---|
| first paint (ms) | 744 (720–752) |
| largest paint (ms) | 1368 (1344–1388) |
| blocked time (ms) | 181 (165–196) |
| main thread work (ms) | 514 (475–548) |
| script transferred (KB) | 366 (366–366) |
| all transferred (KB) | 1464 (1464–1464) |
| JS heap (MB) | 6.36 (6.36–6.36) |
| renderer memory (MB) | 93 (92–93) |

### /demo/?dataset=chulgang&lang=ko, desktop

| metric | before |
|---|---|
| first paint (ms) | 528 (528–540) |
| largest paint (ms) | 728 (724–732) |
| blocked time (ms) | 16 (15–20) |
| main thread work (ms) | 121 (117–127) |
| script transferred (KB) | 366 (366–366) |
| all transferred (KB) | 917 (917–917) |
| JS heap (MB) | 6.65 (6.65–6.66) |
| renderer memory (MB) | 99 (96–100) |

### /demo/?dataset=chulgang&lang=ko, phone

| metric | before |
|---|---|
| first paint (ms) | 784 (760–800) |
| largest paint (ms) | 972 (948–992) |
| blocked time (ms) | 228 (202–245) |
| main thread work (ms) | 462 (412–478) |
| script transferred (KB) | 366 (366–366) |
| all transferred (KB) | 917 (917–917) |
| JS heap (MB) | 6.85 (6.85–6.86) |
| renderer memory (MB) | 92 (89–94) |
