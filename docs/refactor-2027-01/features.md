# 기능 목록

0.11.0(`68ba0e9`)에서 사람이 할 수 있는 일과 확인 방법입니다. "확인"의 파일은 `pnpm test`(단위·통합)나 `pnpm test:e2e`(실제 브라우저)로 돌립니다. 경로를 줄여 `react`는 `packages/react/test`, `cli`는 `packages/cli/test`, `e2e`는 `packages/cli/e2e`, `schema`는 `packages/schema/test`, `web`은 `apps/web/test`입니다.

## 뷰어: 캔버스

| # | 할 수 있는 일 | 확인 |
| --- | --- | --- |
| V1 | 지도를 열면 카드, 흐름 이름, 직각 연결선, 동작 이름이 나온다 | react/canvas-view, react/canvas-layout, e2e/canvas |
| V2 | 끌기, 휠, 두 손가락으로 이동하고 확대·축소한다 | react/canvas-navigation, e2e/canvas |
| V3 | `←` `→` `F` `0` `+` `-` `S` `⌘K` `Esc` 단축키를 쓴다 | react/canvas-shortcuts, react/canvas-navigation |
| V4 | 아래 눈금 막대로 카드를 미리 보고 이동한다 | react/card-navigator, react/canvas-navigation |
| V5 | 미니맵으로 위치를 보고 끌어 이동하며, 접고 편다 | react/minimap, react/canvas-view |
| V6 | 위쪽 현재 위치에서 흐름을 바꾼다 | react/canvas-navigation |
| V7 | 카드를 고르면 이어진 길만 또렷해지고 시작 카드가 표시된다 | react/canvas-view |
| V8 | 카드에 마우스를 올리면 조건과 나가는 선이 나온다 | react/canvas-view |
| V9 | 손잡이로 카드를 옮기고, 여러 장을 모아 옮기고, 키보드로 옮기고, 처음 배치로 되돌린다 | react/card-moving-view, react/card-places, e2e/card-moving |
| V10 | 흐름 하나를 PNG로 저장하거나 복사한다 | react/flow-image, react/flow-image-view, e2e/flow-image |
| V11 | 다시 쓴 흐름이 묶음으로 나오고 원본으로 간다 | react/reused-flow-view, e2e/reused-flow |
| V12 | 좁은 화면에서 흐름이 위에서 아래로 놓인다 | react/canvas-layout, e2e/line-names |
| V13 | 카드 이미지를 못 불러오면 빈 칸 대신 안내가 나온다 | react/canvas-full-screens-view |

## 뷰어: 나머지

| # | 할 수 있는 일 | 확인 |
| --- | --- | --- |
| W1 | 목록 보기로 바꾸고 표에서 카드를 연다 | react/FeatureMapViewer |
| W2 | 카드 상세에서 이미지 확대, 5W1H, 에이전트 정보, 코드 복사를 쓴다 | react/FeatureMapViewer, react/agent-context |
| W3 | 카드를 검색하고 바로 간다 | react/FeatureMapViewer, react/filter |
| W4 | 흐름, 대상, 바뀐 것만, 문제 있는 것만으로 거른다 | react/filter, react/checks-view |
| W5 | 버전을 고르고 비교하며 전후 이미지를 밀어 본다 | react/versions, react/spec-diff |
| W6 | 스토리라인을 골라 미리 보고 PNG, 표, GIF, MP4로 저장한다 | react/storyline-view, react/story-film-view, react/gif, react/mp4, e2e/story-film |
| W7 | 저장된 스토리라인을 연다 | react/saved-story-view, e2e/saved-story |
| W8 | 흐름을 재생하고 멈추고 속도를 바꾼다 | react/replay-view, e2e/replay |
| W9 | 보기 설정 10가지를 바꾸고 기본값으로 되돌린다 | react/view-settings-view, e2e/view-settings |
| W10 | 밝은·어두운·기기 테마를 고르고 기억한다 | react/view-settings-view, e2e/view-settings |
| W11 | 한국어·영어·일본어로 바꾸고 기억한다 | react/language-choice, e2e/language-choice, e2e/one-language |
| W12 | 이미지 열(웹·앱)을 고른다 | react/cover-view, e2e/cover |
| W13 | 링크를 복사하고 그 주소로 같은 곳을 연다 | react/deep-link |
| W14 | 해 본 기록과 문제 표시를 본다 | react/checks-view, e2e/checks |
| W15 | 읽기 모드에서 목록·지도·검색·흐름 메뉴를 쓴다 | react/reader, e2e/reader |
| W16 | React 앱에 `FeatureMapViewer`를 붙이고 서버에서도 그린다 | react/canvas-ssr, react/nested-install, react/app-shell |

## 명령줄

| # | 명령 | 확인 |
| --- | --- | --- |
| C1 | `validate` (`--repo`, `--coverage`, `--checks`, `--json`) | cli/cli, cli/coverage, cli/checks |
| C2 | `snapshot`, `diff`, `query`, `migrate` | cli/cli, cli/migrate, schema/diff, schema/query |
| C3 | `dev`: 고치면 바로 갱신, 로컬 주소만 허용 | cli/build-dev, cli/host-check, cli/settled-reload |
| C4 | `build` (폴더, `--reader`, `--base`, `--flow`) | cli/build-dev, cli/reader, cli/reused-flow |
| C5 | `build --single-file` | cli/single-file, e2e/single-file |
| C6 | `capture`, `webp`, `record`, `video`, `image` | cli/capture-command, cli/webp, cli/image-command, e2e/capture, e2e/webp, e2e/replay |
| C7 | `translate`, `affected`, `add-run`, `pr-table` | cli/translate, cli/affected, cli/add-run, cli/pr-table, e2e/pr-table |
| C8 | 오류는 종료 코드로 알리고 `--version`을 보여 준다 | e2e/bin, cli/release |
| C9 | PR 댓글 액션 | packages/pr-comment/test |

## 파일과 호환

| # | 이어져야 하는 것 | 확인 |
| --- | --- | --- |
| F1 | 파일 하나·여러 파일 지도, 버전 스냅샷, 번역, 재생, 스토리, `uses` | schema 전체 |
| F2 | 브라우저에 저장된 테마, 언어, 보기 설정, 옮긴 카드 | react/view-settings, react/card-places |
| F3 | 예제 네 개와, 가져다 쓰는 프로젝트의 지도(읽기만) | `validate`, `build` 실행 |

## 홍보 사이트

| # | 할 수 있는 일 | 확인 |
| --- | --- | --- |
| S1 | 영어·한국어 홈을 보고 언어와 테마를 바꾼다 | web/home-page, web/home-entry, web/home-theme |
| S2 | 소개 영상을 재생하고 멈춘다 | web/replay-video |
| S3 | 전후 비교를 밀어 보고 설치 명령을 복사한다 | web/home-page |
| S4 | 데모에서 예제 네 개를 바꾸고 JSON을 올린다 | web/dataset-param, web/dataset-loader, web/upload-limits, e2e/demo |
| S5 | 제목, 설명, canonical, 사이트맵, 공유 이미지가 맞다 | web/site-address |
| S6 | 없는 주소는 404 페이지가 나온다 | web/site-address |
