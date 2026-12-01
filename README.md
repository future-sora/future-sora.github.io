# kakebu (家計簿)

공동 가계부 웹앱. 프론트엔드 단독(서버 없음)이며 데이터는 구글 시트에 저장한다.

**라이브: https://future-sora.github.io**

## 기능
- 월별 수입·지출 입력 + 사람별/합계 자동 집계(소비총액·저축가능액·최종저축)
- 대시보드: 최종저축·소득 및 저축률 선그래프, 선택한 달의 저축률, 항목별 지출 비중
- 자산 현황 + 다중 목표 진행률
- 정규화 CSV 가져오기

## 스택
React + Vite + TypeScript · 차트 recharts · 저장소 Google Sheets API (GIS OAuth, token model)

## 개발
```
npm install
npm run dev      # 로컬 개발 서버 (localhost:5173)
npm test         # 단위 테스트 (vitest)
npm run build    # 타입체크 + 프로덕션 빌드
npm run lint     # oxlint
```

## 배포
`main` 푸시 시 GitHub Actions가 GitHub Pages로 자동 배포한다 (`.github/workflows/deploy.yml`).

## UI 아이콘
- 앱 헤더와 로그인 화면에는 가계부를 함께 든 `public/img/char-login-v2.webp` 커플 캐릭터를 사용한다.
- 브라우저 탭에는 `public/img/favicon-ledger.svg`의 청록색 가계부 아이콘을 사용한다.
- 메뉴·편집 도구는 `src/components/Icon.tsx`의 SVG 아이콘을 공유한다.
- 24px viewBox와 기본 1.75px 선 굵기, `currentColor`를 사용하며 화면에서는 14–20px로 표시한다. 메뉴는 옅은 배경을 더하고 편집 도구는 선 위주로 표시한다.
- 아이콘은 장식용이며 버튼의 텍스트를 유지한다. 아이콘만 있는 버튼에는 `aria-label`을 지정한다.

## 인증·데이터
- 구글 OAuth(GIS)로 로그인한 계정 권한으로 비공개 시트를 읽고 쓴다.
- 앱은 시트에 `ledger` / `assets` / `goals` / `rates` / `goal_groups`(상위 목표) 탭이 없으면 자동 생성한다.
- 스키마 설계는 `.claude/docs/data-schema.md` 참조.
- 민감 데이터는 시트에만 있으며 코드·레포에는 포함하지 않는다.
```
