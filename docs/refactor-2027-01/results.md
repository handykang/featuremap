# 성능 결과

기준값은 [baseline.md](baseline.md)에 있습니다. 같은 맥에서 전후 빌드를 번갈아 재고 가운데 값과 (가장 작은 값–가장 큰 값)을 적었습니다. 범위가 겹치면 "차이 없음"입니다. 열기와 이동은 7회, 끌기와 사용 중은 5회, 이미지 저장은 3회, CLI 는 21회, 사이트는 5회입니다.

| 무엇 | 전 | 후 | 변화 | 목표 |
| --- | --- | --- | --- | --- |
| 카드 300장 지도 열기: 카드가 보일 때까지 | 920ms (894–1019) | 237ms (215–268) | −74% (3.9배 빠름) | 시작 −90% 미달, 속도 +200% 달성 |
| 같은 지도를 HTML 파일 하나로 열기 | 1172ms (1152–1198) | 393ms (389–422) | −66% (3배 빠름) | 시작 −90% 미달 |
| 옮긴 카드를 놓고 자리 잡을 때까지 | 738ms (728–743) | 144ms (143–159) | −80% (5.1배 빠름) | 속도 +200% 달성 |
| 이동·확대할 때 프레임당 일 | 3.29 / 6.05ms | 3.29 / 6.09ms | 차이 없음 | 속도 +200% 미달 |
| 연 직후 JS 힙 | 16.2MB | 13.2MB | −18% | 메모리 −70% 미달 |
| 연 직후 렌더러 메모리 | 147MB (146–148) | 128MB (125–131) | −13% | 미달 |
| 연 직후 GPU 메모리 | 159MB (94–213) | 77MB (74–78) | −52% | 미달 |
| 둘러본 뒤 렌더러 메모리 | 278MB (278–289) | 270MB (264–274) | −3% | 미달 |
| 흐름을 이미지로 저장할 때 최대 메모리 | 1680MB (1672–1752) | 720MB (720–723) | −57% | 미달 |
| 흐름을 이미지로 저장하는 시간 | 1127ms (985–1193) | 1125ms (1113–1174) | 차이 없음 | 미달 |
| 개발자용 HTML 파일 하나의 뷰어 코드 | 2338KB | 1272KB | −46% | 정해진 목표 없음 |
| CLI 시작 (`--version`) | 70ms (69–94) | 23ms (22–24) | −68% | 시작 −90% 미달 |
| CLI 시작할 때 메모리 | 61MB | 34MB | −44% | 미달 |
| `validate`, 300장 | 92ms (89–93) | 77ms (77–78) | −16% | 미달 |
| `build`, 300장 | 187ms (181–411) | 112ms (107–163) | −40% | 미달 |
| `build --reader`, 300장 | 208ms (205–222) | 134ms (133–145) | −36% | 미달 |
| `build --single-file`, 300장 | 240ms (237–263) | 200ms (198–234) | −17% | 미달 |
| 데모가 내려받는 스크립트 | 366KB | 337KB | −8% | 미달 |
| 홈 첫 화면 (컴퓨터 / 휴대폰) | 176 / 264ms | 168 / 260ms | 차이 없음 | 미달 |

## 나빠진 것

- 흐름 이미지 파일이 16.14MB 에서 16.46MB 로 2% 커졌습니다. 그리는 곳이 그래픽 메모리에서 일반 메모리로 바뀌어 글자 가장자리의 픽셀이 조금 다릅니다.
- HTML 파일 하나로 열 때 DOM 이 7283개에서 7504개로 3% 늘었습니다.
- 카드를 15장 여닫은 뒤 늘어난 힙이 1.46MB 에서 1.55MB 가 됐습니다. 75장까지 여닫아도 DOM 은 늘지 않고 힙은 20MB 근처에서 멈춰 새는 것은 아닙니다.
- 1차에서는 지도 전체를 보며 움직일 때 프레임당 일이 2.74ms 에서 4.16ms 로 늘었습니다. 2차에서 고쳐 3.39ms 와 3.48ms 로 차이가 없습니다.

## 목표에 못 미친 까닭

- 메모리의 대부분은 펼쳐 놓은 화면 이미지입니다. 1440×900 한 장이 약 5MB 입니다. 더 줄이려면 작은 이미지를 따로 만들어 함께 내보내야 하는데, 파일 형식과 결과물이 바뀝니다.
- 확대할 때는 연결선과 이름 약 1,370개의 굵기와 크기를 프레임마다 다시 맞춥니다. 이 일을 줄이려면 확대하는 동안의 모양이 달라집니다.
- CLI 명령 시간의 대부분은 Node 시작과 지도 검사입니다. Node 컴파일 캐시는 7ms 만 줄어 넣지 않았습니다.
- 홈은 처음부터 미리 그린 HTML 이라 줄일 것이 거의 없었습니다.

## 잰 그대로

### 뷰어 열기

#### open, 300 cards

| metric | before | after | change |
|---|---|---|---|
| cards shown (ms) | 920 (894–1019) | 237 (215–268) | -74.2% |
| screens in view shown (ms) | 964 (942–1206) | 277 (238–350) | -71.3% |
| main thread work (ms) | 1013 (981–1094) | 255 (251–321) | -74.8% |
| JS heap (MB) | 16.18 (16.16–16.19) | 13.2 (13.19–13.21) | -18.4% |
| renderer memory (MB) | 147 (146–148) | 128 (125–131) | -12.9% |
| GPU memory (MB) | 159 (94–213) | 77 (74–78) | -51.6% |
| DOM nodes | 6980 (6980–6980) | 6980 (6980–6980) | 0.0% |

#### open-file, 300 cards

| metric | before | after | change |
|---|---|---|---|
| cards shown (ms) | 1172 (1152–1198) | 393 (389–422) | -66.5% |
| screens in view shown (ms) | 1190 (1169–1222) | 408 (404–440) | -65.7% |
| main thread work (ms) | 1221 (1196–1256) | 419 (414–444) | -65.7% |
| JS heap (MB) | 16.9 (16.88–16.91) | 13.21 (13.19–13.23) | -21.8% |
| renderer memory (MB) | 158 (156–160) | 133 (130–134) | -15.8% |
| GPU memory (MB) | 154 (99–187) | 72 (70–74) | -53.2% |
| DOM nodes | 7283 (7283–7283) | 7504 (7502–7506) | 3.0% |

### 이동

✓ built Large map 300 -> ../../../../../../tmp/fm-ref/bench/before-300 (15 flows, 2 versions, 300 files)
✓ built Large map 300 -> ../../../../../../tmp/fm-ref/bench/before-300.html (68.6 MB, 15 flows, 2 versions, 300 files)
  the file contains internal details such as code paths and conditions; add --reader before you give it to people outside the team
✓ built Large map 300 -> ../../../../../../tmp/fm-ref/bench/before-300-reader.html (67.2 MB, 15 flows, 0 versions, 300 files)
  not on the reader page: conditions.who (300 cards), conditions.why (300 cards), conditions.how (300 cards), code (300 cards), keywords (300 cards), lifecycle (300 cards), agent (300 cards)
✓ built Large map 300 -> ../../../../../../tmp/fm-ref/bench/after-300 (15 flows, 2 versions, 300 files)
✓ built Large map 300 -> ../../../../../../tmp/fm-ref/bench/after-300.html (67.6 MB, 15 flows, 2 versions, 300 files)
  the file contains internal details such as code paths and conditions; add --reader before you give it to people outside the team
✓ built Large map 300 -> ../../../../../../tmp/fm-ref/bench/after-300-reader.html (67.1 MB, 15 flows, 0 versions, 300 files)
  not on the reader page: conditions.who (300 cards), conditions.why (300 cards), conditions.how (300 cards), code (300 cards), keywords (300 cards), lifecycle (300 cards), agent (300 cards)

#### move, 300 cards

| metric | before | after | change |
|---|---|---|---|
| pan: main thread per frame (ms) | 3.29 (2.61–3.56) | 3.29 (2.29–4.04) | 0.0% |
| pan: p95 frame (ms) | 16.7 (16.7–16.8) | 16.7 (16.7–16.8) | 0.0% |
| pan: frames over 25 ms (%) | 0 (0–0) | 0 (0–0) |
| pan, whole map: main thread per frame (ms) | 3.39 (2.35–3.6) | 3.48 (3.32–3.58) | 2.7% |
| pan, whole map: p95 frame (ms) | 16.7 (16.7–16.8) | 16.8 (16.7–16.8) | 0.6% |
| pan, whole map: frames over 25 ms (%) | 0 (0–0) | 0 (0–0) |
| zoom: main thread per frame (ms) | 6.05 (5.91–6.37) | 6.09 (5.95–6.42) | 0.7% |
| zoom: p95 frame (ms) | 33.3 (33.3–33.4) | 33.3 (33.3–33.4) | 0.0% |
| zoom: frames over 25 ms (%) | 7.5 (6.67–9.17) | 7.5 (6.67–8.33) | 0.0% |

### 끌기 (이동 값은 2차 전)

#### move, 300 cards

| metric | before | after | change |
|---|---|---|---|
| pan: main thread per frame (ms) | 2.95 (2.29–3.15) | 2.89 (2.42–3.52) | -2.0% |
| pan: p95 frame (ms) | 16.7 (16.7–16.8) | 16.8 (16.7–16.8) | 0.6% |
| pan: frames over 25 ms (%) | 0 (0–0) | 0 (0–0) |
| pan, whole map: main thread per frame (ms) | 2.74 (2.6–3.23) | 4.16 (3.88–4.61) | 51.8% |
| pan, whole map: p95 frame (ms) | 16.8 (16.7–16.8) | 16.7 (16.7–16.8) | -0.6% |
| pan, whole map: frames over 25 ms (%) | 0 (0–0) | 0 (0–0) |
| zoom: main thread per frame (ms) | 5.99 (5.8–6.19) | 6.22 (5.93–7.45) | 3.8% |
| zoom: p95 frame (ms) | 33.3 (33.3–33.4) | 33.3 (33.3–33.4) | 0.0% |
| zoom: frames over 25 ms (%) | 7.5 (6.67–8.33) | 7.5 (5.83–8.33) | 0.0% |

#### drag, 300 cards

| metric | before | after | change |
|---|---|---|---|
| drag a card: main thread per frame (ms) | 3.84 (2.93–4.09) | 3.12 (2.95–3.57) | -18.7% |
| drag a card: p95 frame (ms) | 16.8 (16.7–16.8) | 16.8 (16.7–16.8) | 0.0% |
| drag a card: frames over 25 ms (%) | 0 (0–1.11) | 0 (0–0) |
| drop a card (ms) | 738 (728–743) | 144 (143–159) | -80.5% |

### 사용 중

#### use, 300 cards

| metric | before | after | change |
|---|---|---|---|
| open a card (ms) | 95.9 (65.9–108) | 84.5 (71.2–96.1) | -11.9% |
| open search (ms) | 62.7 (47.9–64.7) | 61.3 (46.6–62.9) | -2.2% |
| heap growth after 15 cards (MB) | 1.46 (1.45–1.46) | 1.55 (1.55–1.56) | 6.2% |
| DOM growth after 15 cards (nodes) | 0 (0–0) | 0 (0–0) |
| renderer memory after use (MB) | 278 (278–289) | 270 (264–274) | -2.9% |
| GPU memory after use (MB) | 103 (100–146) | 122 (98–141) | 18.4% |

### 이미지 저장

#### image, 300 cards

| metric | before | after | change |
|---|---|---|---|
| save a flow image (ms) | 1127 (985–1193) | 1125 (1113–1174) | -0.2% |
| peak memory while saving (MB) | 1680 (1672–1752) | 720 (720–723) | -57.1% |
| image size (MB) | 16.14 (16.14–16.14) | 16.46 (16.46–16.46) | 2.0% |

### CLI

#### --version

| metric | before | after | change |
|---|---|---|---|
| time (ms) | 70.24 (69.16–93.57) | 22.68 (22.05–23.5) | -67.7% |
| peak memory (MB) | 61.02 (60.8–61.41) | 34.2 (34.13–34.36) | -44.0% |

#### validate, example

| metric | before | after | change |
|---|---|---|---|
| time (ms) | 85.22 (84.51–86.46) | 71.43 (70.94–87.59) | -16.2% |
| peak memory (MB) | 64.86 (64.42–65.13) | 60.27 (59.84–60.63) | -7.1% |

#### build, example

| metric | before | after | change |
|---|---|---|---|
| time (ms) | 91.77 (91.01–96.87) | 76.22 (75.56–82.49) | -16.9% |
| peak memory (MB) | 64.41 (63.95–64.77) | 59.63 (59.23–60.02) | -7.4% |

#### validate, 300 cards

| metric | before | after | change |
|---|---|---|---|
| time (ms) | 91.73 (89.4–92.86) | 77.07 (76.53–78) | -16.0% |
| peak memory (MB) | 70.14 (69.92–73.8) | 65.69 (65.39–66.23) | -6.3% |

#### query, 300 cards

| metric | before | after | change |
|---|---|---|---|
| time (ms) | 92.71 (90.54–95.38) | 77.99 (77.2–78.54) | -15.9% |
| peak memory (MB) | 70.11 (69.83–73.44) | 66.42 (65.92–66.83) | -5.3% |

#### build, 300 cards

| metric | before | after | change |
|---|---|---|---|
| time (ms) | 187 (181–411) | 112 (107–163) | -40.1% |
| peak memory (MB) | 75.45 (74.91–76.94) | 67.7 (67.2–68.06) | -10.3% |

#### build --reader, 300 cards

| metric | before | after | change |
|---|---|---|---|
| time (ms) | 208 (205–222) | 134 (133–145) | -35.6% |
| peak memory (MB) | 130 (130–132) | 116 (116–117) | -10.8% |

#### build --single-file, 300 cards

| metric | before | after | change |
|---|---|---|---|
| time (ms) | 240 (237–263) | 200 (198–234) | -16.7% |
| peak memory (MB) | 131 (129–133) | 108 (108–115) | -17.6% |

### 사이트

#### /, desktop

| metric | before | after | change |
|---|---|---|---|
| first paint (ms) | 176 (172–196) | 168 (164–184) | -4.5% |
| largest paint (ms) | 276 (272–292) | 268 (260–276) | -2.9% |
| blocked time (ms) | 0 (0–0) | 0 (0–0) |
| main thread work (ms) | 79.99 (77–131) | 81.02 (76.97–94.07) | 1.3% |
| script transferred (KB) | 145 (145–145) | 145 (145–145) | 0.0% |
| all transferred (KB) | 863 (863–863) | 863 (863–863) | 0.0% |
| JS heap (MB) | 3.3 (3.3–3.3) | 3.3 (3.29–3.3) | 0.0% |
| renderer memory (MB) | 88 (87–90) | 88 (87–88) | 0.0% |

#### /, phone

| metric | before | after | change |
|---|---|---|---|
| first paint (ms) | 264 (244–288) | 260 (256–268) | -1.5% |
| largest paint (ms) | 372 (356–384) | 364 (360–376) | -2.2% |
| blocked time (ms) | 6 (4–7) | 8 (5–11) | 33.3% |
| main thread work (ms) | 281 (267–299) | 283 (276–306) | 0.7% |
| script transferred (KB) | 145 (145–145) | 145 (145–145) | 0.0% |
| all transferred (KB) | 638 (638–638) | 638 (638–638) | 0.0% |
| JS heap (MB) | 3.25 (3.25–3.25) | 3.25 (3.25–3.25) | 0.0% |
| renderer memory (MB) | 81 (81–82) | 81 (81–82) | 0.0% |

#### /demo/?lang=en, desktop

| metric | before | after | change |
|---|---|---|---|
| first paint (ms) | 552 (524–560) | 508 (500–532) | -8.0% |
| largest paint (ms) | 1164 (1144–1184) | 1120 (1116–1148) | -3.8% |
| blocked time (ms) | 26 (13–30) | 22 (13–33) | -15.4% |
| main thread work (ms) | 197 (169–211) | 176 (156–236) | -10.7% |
| script transferred (KB) | 366 (366–366) | 337 (337–337) | -7.9% |
| all transferred (KB) | 1464 (1464–1464) | 1435 (1425–1435) | -2.0% |
| JS heap (MB) | 6.28 (6.28–6.28) | 5.48 (5.48–5.48) | -12.7% |
| renderer memory (MB) | 101 (99–101) | 99 (98–100) | -2.0% |

#### /demo/?lang=en, phone

| metric | before | after | change |
|---|---|---|---|
| first paint (ms) | 732 (708–776) | 684 (664–764) | -6.6% |
| largest paint (ms) | 1356 (1332–1424) | 1312 (1292–1428) | -3.2% |
| blocked time (ms) | 184 (155–241) | 161 (141–301) | -12.5% |
| main thread work (ms) | 495 (443–597) | 458 (424–684) | -7.5% |
| script transferred (KB) | 366 (366–366) | 337 (337–337) | -7.9% |
| all transferred (KB) | 1464 (1464–1464) | 1435 (1425–1435) | -2.0% |
| JS heap (MB) | 6.36 (6.36–6.37) | 5.57 (5.56–5.57) | -12.4% |
| renderer memory (MB) | 93 (93–93) | 91 (90–92) | -2.2% |

#### /demo/?dataset=chulgang&lang=ko, desktop

| metric | before | after | change |
|---|---|---|---|
| first paint (ms) | 532 (516–548) | 512 (492–516) | -3.8% |
| largest paint (ms) | 744 (708–756) | 712 (692–720) | -4.3% |
| blocked time (ms) | 17 (10–23) | 21 (8–24) | 23.5% |
| main thread work (ms) | 129 (119–151) | 134 (108–138) | 3.9% |
| script transferred (KB) | 366 (366–366) | 337 (337–337) | -7.9% |
| all transferred (KB) | 917 (917–917) | 888 (877–888) | -3.2% |
| JS heap (MB) | 6.65 (6.65–6.66) | 5.74 (5.74–5.74) | -13.7% |
| renderer memory (MB) | 99 (98–99) | 96 (92–98) | -3.0% |

#### /demo/?dataset=chulgang&lang=ko, phone

| metric | before | after | change |
|---|---|---|---|
| first paint (ms) | 764 (748–784) | 708 (692–756) | -7.3% |
| largest paint (ms) | 960 (948–968) | 908 (896–944) | -5.4% |
| blocked time (ms) | 217 (195–228) | 185 (175–226) | -14.7% |
| main thread work (ms) | 417 (389–451) | 395 (377–468) | -5.3% |
| script transferred (KB) | 366 (366–366) | 337 (337–337) | -7.9% |
| all transferred (KB) | 917 (917–917) | 888 (888–888) | -3.2% |
| JS heap (MB) | 6.86 (6.85–6.86) | 6.05 (6.05–6.05) | -11.8% |
| renderer memory (MB) | 92 (89–93) | 89 (88–89) | -3.3% |
