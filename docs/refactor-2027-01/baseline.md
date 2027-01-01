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
node tools/bench/viewer.mjs --repo before=<기준 폴더> --work <임시 폴더> --runs 5 open open-file move drag use image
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
