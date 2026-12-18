# greet — 말하기가 두려운 사람을 위한 AI 면접 코치 (MVP)

한 문장 말하기부터 카메라 모의면접 검사까지, 내 속도로 올라가는 면접 연습 웹앱.

## 실행

```bash
npm install
cp .env.example .env.local   # AI_GATEWAY_API_KEY 입력 (없어도 실행됨)
npm run dev
```

Chrome 또는 Edge에서 http://localhost:3000 을 여세요 (음성 인식은 이 두 브라우저에서 동작).

## MVP 범위

| 단계 | 화면 | 내용 |
| --- | --- | --- |
| 온보딩 | `/onboarding` | 이력서 올리기(건너뛰기 가능) → 질문 5개로 말하기 부담 진단 → 시작 단계 추천, 부담이 크면 느린 모드 자동 켜기 |
| 이력서 맞춤 질문 | `/resume` | 이력서(PDF·Word·텍스트·이미지 또는 붙여넣기) → 직무 판단 + 내 경험을 묻는 맞춤 질문. 예상 답안 읽기·답변 빌더·모의면접에 함께 나옴. 파일은 저장하지 않고 결과만 브라우저에 저장 |
| 1단계 스피킹 코치 | `/coach` | 1분 호흡, 소리 내어 읽기, 예상 답안 읽기(한 문장씩 → 전체 → 가리고 말하기, 놓친 낱말 표시), 한 문장 말하기, 30초 답변 (3회 성공 시 2단계 열림) |
| 2단계 답변 빌더 | `/builder` | 키워드 3개 → STAR 답변 뼈대, 면접 표현 다듬기, 보며/가리고 말하기, 답변 노트 (3개 저장 시 3단계 열림) |
| 3단계 모의면접 검사 | `/interview` | 카메라 적응 20초 → AI 면접관 질문 3개 + 꼬리질문 1개 → 태도 판정(시선·표정·자세·제스처·말 습관), 장면 다시보기, 답변 피드백 |
| 설정 | `/settings` | 생각할 시간, 면접관 말 속도, 느린 모드, 판정에서 뺄 항목, 직무, 기록 삭제 |

4단계 실전 AI 면접(압박 모드)은 v2.

## 구조

- `src/lib/vision.ts` — MediaPipe 얼굴·포즈·손 인식 (브라우저 안에서 처리, 영상은 서버로 가지 않음)
- `src/lib/attitude.ts` — 프레임 특징 → 태도 판정 + 짚어볼 장면. 기준은 적응 단계에서 잰 "내 평소 모습"
- `src/lib/audio.ts` — 마이크 음량 기반 음성 활동 감지 (말한 시간, 긴 침묵)
- `src/lib/speech.ts` — 브라우저 음성 인식 (Web Speech API, ko-KR)
- `src/lib/metrics.ts` — 말 속도(음절/분), 군말, 즉시 피드백
- `src/app/api/*` — AI Gateway로 Claude 호출 (`star`, `polish`, `feedback`, `followup`). 키가 없거나 실패하면 규칙 기반 응답
- `src/lib/samples.ts`, `src/app/api/sample` — 질문 60개의 예상 답안(미리 작성), "다른 예시 보기"는 AI가 새로 작성
- `src/lib/resume.ts`, `src/app/api/resume` — 이력서 글자 추출(unpdf, mammoth) → Claude로 직무·맞춤 질문 생성. AI가 없으면 키워드로 직무 분류 + 경험 줄을 골라 질문 틀 채우기
- `src/app/api/tts` — AI 면접관 목소리 (AI Gateway 음성 합성, 기본 ElevenLabs multilingual v2). 실패하면 브라우저 기본 음성. 같은 질문은 CDN 캐시
- `src/lib/progress.ts` — 진행 상황·설정을 localStorage에 저장 (계정·DB 없음)

## 알려진 한계 (다음 작업)

- 음성 인식은 브라우저 내장 기능이라 Chrome은 음성을 Google 서버로 보내고, 군말("어", "음")을 지우는 경우가 있다. PRD대로 전용 STT로 교체 필요.
- 태도 판정 임계값은 초기 가설이다. 베타 테스터 데이터로 조정해야 한다.
- 로그인·DB가 없어 기록은 브라우저 한 곳에만 남는다.
- 질문 세트는 공통 20개 + 직무별 10개 (PRD 목표: 공통 30 + 직무별 20).
