# 출강이오 (Chulgang) — 한국어 샘플

출강이오(https://www.chulgang25.com/)의 **비로그인 공개 화면**(A. 게스트 · 공개)을 화면 카드와 5W1H 로 정리한 샘플입니다.
카드에는 Playwright 로 캡처한 실제 공개 화면(데스크톱 1280x800, 모바일 390x844)이 연결되어 있습니다.
로그인·어드민 화면과 개인정보는 포함하지 않았고, 설명 문구(5W1H)와 `agent` 메타데이터는 설명용 예시입니다.

- 흐름: 홈 → 클래스 찾기 / 기획전 / 출강업체 등록 → 프로그램 상세 → 견적 요청, 출강업체 등록 → FAQ
- 버전: `2.0.0` → `2.1.0` (기획전 화면 추가, 홈·클래스 찾기 설명 갱신). 2.0.0 홈 카드의 Before 이미지는 비교 슬라이더 시연을 위해 같은 페이지의 다른 스크롤 위치 캡처를 씁니다.
- 이미지: `shots/*.webp` (웹 데모는 `apps/web/public/demo-shots/chulgang/` 에 같은 파일을 둡니다)
- 검증: `featuremap validate examples/chulgang`
- 비교: `featuremap diff examples/chulgang --from 2.0.0 --to 2.1.0`
