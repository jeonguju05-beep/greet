# 인수인계 (HANDOFF)

다른 컴퓨터에서 greet 작업을 이어가기 위한 메모. 기능 목록과 폴더 구조는 [README.md](README.md)에 있다.
마지막 갱신: 2026-12-18, 커밋 `f262619` 기준.

## 1. 노트북에서 처음 세팅하기

```bash
git clone https://github.com/jeonguju05-beep/greet.git
cd greet
npm install            # Node 22 이상 필요 (AI SDK 7). 작업 PC는 Node 26
npm i -g vercel        # 없으면
vercel login
vercel link            # 팀 lemonwork → 기존 프로젝트 greet 선택
vercel env pull .env.local   # VERCEL_OIDC_TOKEN을 받아와 로컬에서도 AI Gateway 인증 (약 12시간마다 다시 pull)
npm run dev
```

- `.env.local`, `.vercel/`은 git에 없다(비밀값). 위 명령으로 노트북에서 새로 만든다.
- OIDC 대신 `.env.local`에 `AI_GATEWAY_API_KEY=`를 넣어도 된다 (Vercel 대시보드 → AI Gateway → API Keys).
- Chrome 또는 Edge로 연다. 음성 인식(Web Speech API)이 이 두 브라우저에서만 동작한다. 카메라·마이크가 있어야 모의면접을 끝까지 시험할 수 있다.

## 2. 배포

- GitHub `master`에 push하면 Vercel이 **프로덕션에 자동 배포**한다 → https://greet-bay.vercel.app
- Vercel 프로젝트: 팀 `lemonwork` / 프로젝트 `greet`
- 저장소는 **공개(public)** 다. 비밀값을 커밋하지 말 것.

## 3. 지금 막혀 있는 것 (가장 중요)

**AI Gateway가 모든 호출을 403으로 거절 중**: "To use free AI Gateway credit, add a credit card".
Vercel 팀에 결제 카드를 등록해야 풀린다 → https://vercel.com/lemonwork/~/ai-gateway?modal=add-credit-card

그 전까지 모든 AI 기능은 규칙 기반 대체 동작으로 돌아간다 (응답의 `source: "local"`):

| 기능 | API | 대체 동작 |
| --- | --- | --- |
| 답변 뼈대(STAR) | `/api/star` | 키워드를 틀에 넣기 |
| 표현 다듬기 | `/api/polish` | 정규식 규칙 |
| 면접 피드백 | `/api/feedback` | 고정 문구 |
| 꼬리질문 | `/api/followup` | 고정 질문 |
| 예상 답안 "다른 예시" | `/api/sample` | 미리 쓴 답안 / 경험 이름을 넣은 틀 |
| 이력서 분석 | `/api/resume` | 키워드 직무 분류 + 경험 줄 골라 질문 틀 (이미지 이력서는 불가) |
| 면접관 목소리 | `/api/tts` | 503 → 브라우저 speechSynthesis (실패 후 5분간 AI 음성 건너뜀) |

**카드 등록 후 꼭 확인할 것 (아직 한 번도 실제로 못 돌려봄)**
1. `/api/tts` 실제 음성이 나오는지: 설정 화면 "들어보기"
2. `/api/resume`에 실제 한글 PDF 이력서 → Claude 분석 결과 품질
3. `/api/star`, `/api/polish`, `/api/feedback`, `/api/followup`, `/api/sample?variant=1` 응답이 `source: "ai"`인지

## 4. 아직 검증 못 한 것

- **실제 카메라·마이크로 모의면접 전체 흐름** (개발 PC의 내장 브라우저에 카메라가 없었음). 태도 판정은 합성 데이터로만 시험함.
- 예상 답안 따라 읽기에서 놓친 낱말 표시: 판정 로직만 단위 시험, 실제 마이크로는 미확인.
- 태도 판정 임계값(`src/lib/attitude.ts`)은 초기 가설. 실사용 데이터로 조정 필요.

## 5. 이 프로젝트의 함정

- **Next.js 16.5 + `cacheComponents: true`**: 학습된 Next 지식과 다르다. 코드 쓰기 전에 `node_modules/next/dist/docs/`를 읽을 것 (AGENTS.md).
  - 페이지에서 `searchParams`/`useSearchParams`를 읽으면 `<Suspense>` 안에서 읽어야 한다. 안 그러면 "blocking-prerender" 오류. 예: `src/app/coach/page.tsx`
  - 클라이언트 프리렌더 중 `new Date()` 같은 값을 쓰면 빌드가 깨진다. 홈의 연속 연습일은 `useHydrated()` 이후에만 계산.
- **AI SDK 7**: `generateText` + `Output.object({ schema })`, `generateSpeech`. 문서는 `node_modules/ai/docs/`.
- 모델 이름은 `src/lib/ai.ts`의 `MODEL_MAIN`(claude-sonnet-5.5), `MODEL_FAST`(claude-haiku-5.5). AI 가능 여부는 `aiAvailable()` (키, OIDC, 또는 Vercel 런타임).
- 저장은 전부 브라우저 localStorage (`greet.state.v1`, `src/lib/progress.ts`). 로그인·DB 없음. 필드를 추가하면 `DEFAULT_STATE`에도 넣을 것 (옛 데이터와 병합됨).
- 예상 답안(`src/lib/samples.ts`)을 고치면 `src/components/SampleReading.tsx`의 `fetchSample`에 있는 `v: "2"`를 올릴 것. `/api/sample`이 브라우저 1시간, CDN 30일 캐시라 예전 답안이 남는다.
- Windows에서 curl로 한글을 보낼 때 깨지면 UTF-8 파일로 `--data-binary @file` 사용.

## 6. 확인 명령

```bash
npx tsc --noEmit && npx eslint src && npm run build
```

API 빠른 확인 (개발 서버가 3000번일 때):

```bash
curl -s -G localhost:3000/api/sample --data-urlencode "id=c01" --data-urlencode "q=자기소개"
curl -s -X POST localhost:3000/api/resume --form-string "text=$(cat 이력서.txt)"
```

## 7. 다음에 할 만한 일

- [ ] Vercel에 카드 등록 → 3장의 "카드 등록 후 확인" 진행
- [ ] 실제 카메라로 모의면접 한 바퀴, 태도 판정 임계값 조정
- [ ] 음성 인식을 전용 STT로 교체 (지금은 Chrome이 음성을 Google로 보내고 "어/음"을 지움)
- [ ] 질문 수 늘리기: 지금 공통 20 + 직무별 10 (PRD 목표: 공통 30 + 직무별 20)
- [ ] 로그인·DB (지금은 기록이 브라우저 한 곳에만 남음)
- [ ] 4단계 실전 AI 면접 (PRD v2)

## 8. 참고

- PRD (Claude Docs): https://claude.ai/artifact/6664ou3TCsF2CRGgNcQxfL
- GitHub: https://github.com/jeonguju05-beep/greet
- 프로덕션: https://greet-bay.vercel.app
