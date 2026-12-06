# nextschedule (전담 시간표 설계)

## 스킬과 함께 고치기 (필수)

이 웹앱의 엔진은 공개 스킬 저장소 [starrylifee/nexttimetable-skill](https://github.com/starrylifee/nexttimetable-skill)(로컬 `C:\Project_Codes\20261206 nexttimetable-skill`)에 복사돼 다른 학교 선생님들이 쓴다. 아래 파일을 고치면 웹앱 배포를 확인한 뒤 **스킬도 같이 갱신하고 푸시해야 작업 완료**다.

| 웹앱에서 고친 것 | 스킬에서 할 일 |
|---|---|
| `js/engine.js`, `js/export-hwpx.js`, `js/hwpx-template.js`, `js/vendor/jszip*` | 스킬 폴더에서 `npm run sync` (engine/ 복사본 갱신) |
| 빠른 추가 문법(`TT.parseQuick`: 덧붙임 낱말, 학년·반 적는 법) | `references/조건-형식.md`의 "전담 한 줄", `SKILL.md` 4단계 예시 표 |
| 상태 모양(`TT.normalize`: 교사 줄 항목, 특별실, 비워 둘 시간, 교시 기본값) | `scripts/conditions.js`, `references/조건-형식.md`, `SKILL.md` 2단계 기본 교시 표 |
| 한글·인쇄 표 모양(`app.js`의 `hwpxPages`) | `scripts/pages.js` (같은 내용을 화면 없이 옮긴 것) |
| 경고 문장·겹침 처리 원칙 | `SKILL.md`의 "지켜야 할 원칙"과 "보고" |

순서:
1. 웹앱 커밋 → 푸시 → https://nexttimetable.vercel.app 에 반영됐는지 확인(`index.html`의 `?v=` 값을 올려 두면 확인이 쉽다)
2. 스킬 폴더에서 `npm run sync`, 위 표에 해당하는 파일 손보기
3. `npm run example` → `ok: true`, `겹침 0`, 세 파일(html·hwpx·json) 생성 확인
4. 스킬 커밋(메시지에 웹앱 커밋 해시 적기) → 푸시

화면만 바꾸는 수정(`css/`, `app.js`의 화면·입력 처리)은 스킬과 상관없다.

## 그 밖의 규칙

- 엔진 점검은 Node에서 바로 한다: `node -e "const TT=require('./js/engine.js'); console.log(TT.generate(TT.sample()).miss)"`
- 해결책은 넣은 조건(시수·교시·담당) 그대로 배치를 찾는 것이다. 조건을 줄이거나 바꾸자는 버튼·안내를 넣지 않는다.
- 학교 실명·선생님 실명 데이터는 저장소에 넣지 않는다.
