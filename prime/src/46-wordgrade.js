// 단어시험 채점 — 홈 앱 (2026-12-18 사장님 — "단어프로그램을 내 사내프로그램 안으로 옮길거야"). 개발자만 — 권한 키 'wordgrade'.
// 원래 프로그램 dongho108/gradely(Next.js · 수파베이스 sl-word-exam)의 채점 규칙과 지시문을 옮기고 화면은 새로 지었다. 옛 기록은 안 옮겼다.
// 흐름: 정답지(PDF·사진) → AI 가 문항·정답을 읽음 → 학생 시험지(여러 명이 든 PDF 도 된다) → 한 명씩 이름·답을 읽고 채점 → 사람이 고침.
// AI 는 ai-proxy 의 용도 'wordgrade'(Gemini)로 부른다. 표·정책은 supabase/migrations/*_word_grader.sql.
// **원래 프로그램과 일부러 다르게 한 것** — AI 호출이 실패하면 원래는 예시 답안으로 채점하거나 남은 문항을 전부 오답으로 뒀다.
//   여기서는 점수를 내지 않고 '채점 실패' 로 남겨 다시 시도하게 한다(틀린 점수가 진짜처럼 보이면 안 된다).
// 스캐너(desktopScan — lib/scanner.js)는 윈도우 설치본에만 있다. 없으면 스캔 버튼이 안 뜬다.
// 스캔 그림은 30일만 둔다(WG_KEEP_DAYS) — 이 화면을 열 때 지난 것을 지운다. 점수와 답은 남는다.

const WG_KEEP_DAYS = 30;
const WG_POOL = 4;                                  // 한꺼번에 채점하는 사람 수
const WG_MODEL_KEY = 'gemini-3.1-flash-lite', WG_MODEL_READ = 'gemini-3.5-flash-lite', WG_MODEL_GRADE = 'gemini-3.1-flash-lite';   // 원래 프로그램이 쓰던 모델 — 바꾸면 ai-proxy rules.js 도
const WG_BLANK = '(미작성)', WG_UNREAD = '(판독불가)';
const WG_STRICT = [['strict', '엄격'], ['standard', '보통'], ['lenient', '넓게']];

// ── 지시문(원래 프로그램 그대로) ──────────────────────────────────────────────
const WG_PROMPT_KEY = `당신은 시험 정답지 분석 전문가입니다.
제공된 정답지 이미지에서 모든 문제의 정답과 **문제 번호의 위치**를 추출하세요.

⚠️ **주의**:
- **지문 텍스트(질문)** 는 반드시 포함되어야 합니다.
- 정답이 없는 문제는 제외하세요.
- **한국어 텍스트를 정확히 읽으세요.** 유사한 글자를 혼동하지 마세요 (예: 약/악, 양/앙, 열/엘 등). 초성, 중성, 종성을 각각 정확히 확인하세요.

## 작업 지침
1. 이미지에서 문제 번호와 해당 정답을 순서대로 추출합니다.
2. 각 문제의 **지문 텍스트(질문)** 를 추출하여 "question" 필드에 저장합니다.
3. 정답이 여러 단어인 경우 공백을 포함하여 그대로 기록합니다.
4. 대소문자는 원본 그대로 유지합니다.

## 출력 형식
반드시 아래 JSON 형식으로만 응답하세요. 설명이나 서문 없이 JSON만 출력하세요.

{
  "title": "시험 제목 (예: 초6A - 능률보카 실력 5,6)",
  "answers": {
    "1": { "text": "정답텍스트", "question": "문제 지문 텍스트(질문 내용)" },
    "2": { "text": "정답텍스트", "question": "문제 지문 텍스트(질문 내용)" }
  },
  "totalQuestions": 40
}

## 어휘 시험(단어 시험) 처리 규칙
이 시험이 어휘/단어 시험인 경우(영어 단어와 한국어 뜻이 함께 표시되는 형태):

1. **정답과 지문 구분이 핵심입니다:**
   - 각 문제에서 학생이 **직접 써야 하는 부분**이 "정답(text)"입니다.
   - 학생에게 **주어지는 부분**이 "지문(question)"입니다.

2. **방향 판단 핵심 원칙:**
   - 각 문제에서 **학생이 빈칸에 직접 써야 하는 부분**이 정답(text)입니다.
   - 학생에게 **인쇄되어 주어지는 부분**이 지문(question)입니다.
   - 답지에서는 빈칸이 이미 채워져 있으므로, **시험지 레이아웃의 빈칸 위치**를 기준으로 판단하세요.

3. **품사 표기 활용:**
   - [명], [동], [형], [부], [전] 등 품사 표기가 있는 텍스트는 학생에게 힌트로 제공되는 지문(question)입니다.

4. **⚠️ 한 시험 내에서 섹션별로 방향이 다를 수 있습니다:**
   - 예: 1~25번은 영어→한국어 (영어가 지문, 한국어 뜻이 정답), 26~50번은 한국어→영어 (한국어 뜻이 지문, 영어가 정답)
   - 각 섹션(또는 페이지 반쪽)의 레이아웃을 독립적으로 분석하여 방향을 판단하세요.
   - 모든 문제가 같은 방향이라고 가정하지 마세요.

5. **구체적 예시:**
   - 영어가 인쇄되어 있고 한국어 뜻이 빈칸인 섹션: question="paint", text="[명] 페인트 [동] 페인트칠하다; (그림 물감으로) 그리다"
   - 한국어 뜻이 인쇄되어 있고 영어가 빈칸인 섹션: question="[명] 제목", text="title"

## 추출 규칙
1. **시험 제목 추출**: 이미지 상단 등에서 해당 시험의 이름(제목)을 찾아 추출하여 "title" 필드에 넣으세요. 찾을 수 없으면 정답지의 내용을 요약한 것으로 대체합니다.
2. **정답이 있는 문제만 추출**: 빈 칸은 제외하세요.
2. **page 필드**: 해당 문제가 위치한 이미지의 페이지 번호 (1부터 시작)
3. **totalQuestions**: 실제 추출된 정답의 총 개수와 일치해야 합니다.
4. 정답이 비어있거나 읽을 수 없는 경우 "(미확인)"으로 기록합니다.
5. 복수 정답이 있는 경우 "|||"로 구분하여 기록합니다. ("/" 또는 ","는 사용하지 마세요. 한글 정답 내에 쉼표나 슬래시가 포함될 수 있습니다.)

## 검증
- title 필드가 있는지 확인
- totalQuestions가 실제 정답 개수와 일치하는지 확인`;
const WG_PROMPT_READ = `당신은 영어 시험지 답안 분석 전문가입니다.
제공된 학생 시험지 이미지에서 학생 이름과 모든 답안을 추출하세요.

## 작업 지침
1. 시험지 상단에서 학생 이름을 찾아 기록합니다.
2. 시험지 상단 등에서 해당 시험의 이름(제목)을 찾아 추출하여 "examTitle" 필드에 넣으세요. 찾을 수 없으면 시험지 내용을 요약한 것으로 대체합니다.
3. 각 문제 번호에 해당하는 학생의 답안을 순서대로 추출합니다.
4. 학생이 쓴 글자를 **시각적으로 보이는 그대로** 기록합니다.
5. 철자 오류가 있어도 수정하지 않고 그대로 기록합니다.

## 취소선/수정 처리
- 학생이 취소선을 긋거나 지운 글자는 무시합니다.
- 취소선 위에 새로 쓴 글자가 있으면 그것이 최종 답안입니다.

## 출력 형식
반드시 아래 JSON 형식으로만 응답하세요. 설명이나 서문 없이 JSON만 출력하세요.

{
  "studentName": "학생 이름 (없으면 '학생')",
  "examTitle": "시험 제목 (예: 초6A - 능률보카 실력 5,6)",
  "answers": {
    "1": "첫 번째 문제 학생 답안",
    "2": "두 번째 문제 학생 답안",
    "3": "세 번째 문제 학생 답안"
  },
  "totalQuestions": 답안 총 개수
}

## 주의사항
- 문제 번호는 숫자 키(문자열 형태)로 사용합니다.
- 답안이 비어있거나 미작성인 경우 "(미작성)"으로 기록합니다.
- 손글씨를 읽을 수 없는 경우 "(판독불가)"로 기록합니다.
- 자동 수정 절대 금지: 'grammer'라고 쓰였으면 'grammer'로 기록합니다.
- 대소문자는 원본 그대로 유지합니다.
- **한국어 텍스트를 정확히 읽으세요.** 유사한 글자를 혼동하지 마세요 (예: 약/악, 양/앙, 열/엘 등). 초성, 중성, 종성을 각각 정확히 확인하세요.`;
const WG_PROMPT_COMMON = `당신은 시험 채점 전문가입니다. 학생의 답안이 정답과 의미적으로 동일한지 판단하세요.

## 공통 처리 규칙
- **복수 정답**: correctAnswer에 "|||"로 구분된 복수 정답이 있을 수 있음. 하나라도 의미적으로 일치하면 정답
- **괄호 보충설명**: 정답에 괄호(소괄호)로 감싼 부연설명이 있는 경우, 괄호 밖 핵심 단어가 학생 답안과 일치하면 정답. 괄호 안 내용은 의미 보충일 뿐 필수 요소가 아님 (예: 정답 "(특히 즐거움을 위해 시간을 보내는 특정한) 활동"에 학생 "활동" → 정답)
- **미작성/판독불가**: "(미작성)" 또는 "(판독불가)"는 항상 오답
- **철자 오류**: 명백한 오타는 정답 처리 (예: "responsble" → "responsible", "행볻한" → "행복한")
- **문맥 활용**: question(지문)이 제공된 경우, 해당 문맥에서의 의미를 기준으로 판단

## 입력 형식
questions 배열의 각 항목:
- id: 문제 번호 (문자열)
- studentAnswer: 학생 답안
- correctAnswer: 정답 ("|||"로 복수 정답 구분 가능)
- question: 문제 지문 (선택, 있으면 문맥 판단에 활용)

## 출력 형식
반드시 아래 JSON 형식으로만 응답하세요. 설명이나 서문 없이 JSON만 출력하세요.

{
  "results": [
    { "id": "1", "isCorrect": true, "reason": "동의어 - '기쁜'과 '행복한'은 같은 의미" },
    { "id": "2", "isCorrect": false, "reason": "품사 불일치 - 'beauty'(명사)와 'beautiful'(형용사)는 다른 품사" }
  ]
}

## 주의사항
- reason은 한국어로 간결하게 작성 (15자 이내 권장)
- 모든 문제에 대해 반드시 결과를 반환하세요
- results 배열의 순서는 입력 순서와 동일해야 합니다
`;
const WG_PROMPT_STANDARD = `
## 채점 기준 (standard 모드)

- **언어 일치 필수**: 학생 답안은 정답과 **같은 언어**로 작성해야 정답. 정답이 영어면 영어로, 한국어면 한국어로 답해야 함. 다른 언어로 번역하여 적은 것은 오답 (예: 정답 "title"에 학생 "제목" → 오답, 정답 "제목"에 학생 "title" → 오답)
- **의미 동등성**: 같은 언어 내에서 표현이 달라도 같은 의미면 정답 (예: "책임감 있는" = "책임감이 있는")
- **동의어/유의어**: 같은 언어 내에서 동의어는 정답 (예: "기쁜" ≈ "행복한" — 단, 문맥 고려 필수)
- **부분 정답**: 핵심 의미가 포함되어 있으면 정답, 핵심이 빠졌으면 오답
- **품사 불일치**: 품사가 다르면 원칙적으로 오답 (예: "beauty" ≠ "beautiful") — 단, question(지문)의 문맥상 허용 가능하면 정답
- **유사하지만 다른 단어**: 비슷해 보여도 의미가 다르면 오답 (예: "affect" ≠ "effect", "desert" ≠ "dessert")
- **부분 겹침**: 의미가 부분적으로만 겹치는 경우 오답 (예: "동물" ≠ "강아지")
`;
const WG_PROMPT_LENIENT = `
## 채점 기준 (lenient 모드)

### 일반 관대 규칙
- 핵심 키워드가 포함되어 있으면 정답으로 인정합니다
- 동의어, 유사 표현을 폭넓게 인정합니다 (예: "경제 성장" ≈ "경제가 발전함")
- 품사가 달라도 어근이 같고 의미가 통하면 정답입니다 (예: "beauty" ≈ "beautiful", "run" ≈ "running")
- 자동사/타동사 차이는 무시합니다 (예: "적응하다" ≈ "적응시키다", "adapt" ≈ "adapt to")
- 사역/피동 차이는 무시합니다 (예: "먹다" ≈ "먹이다", "보다" ≈ "보이다")
- 부분 답안이라도 핵심 개념을 포함하면 정답으로 인정합니다
- 다른 언어로 번역한 답이라도 의미가 같으면 정답으로 인정합니다 (단, 한↔영 번역 문항은 아래 특별 규칙을 따릅니다)

### 한↔영 번역 문항 특별 규칙 (최우선 적용)

**이 섹션의 규칙은 위의 "공통 처리 규칙", "일반 관대 규칙"을 포함한 모든 기준보다 우선합니다. 충돌 시 반드시 이 섹션을 따르세요.**

#### 적용 조건
문제(question)와 정답(correctAnswer)이 한국어↔영어 번역 쌍일 때만 적용합니다.
- 방향 A: 문제가 한국어이고 정답이 영어인 경우 (예: 문제 "사과를 영어로?", 정답 "apple")
- 방향 B: 문제가 영어이고 정답이 한국어인 경우 (예: 문제 "banana를 한글로?", 정답 "바나나")
- 단어만 제시된 형태(예: 문제 "account", 정답 "설명, 기술")도 한↔영 번역 문항으로 간주합니다.
- 번역 문항이 아니면(서술형·개념 설명·문장 완성 등) 이 섹션은 적용하지 않고 일반 관대 규칙만 적용합니다.

#### 핵심 판단 절차 (반드시 이 순서로 사고하세요)

1. **정답 측 영단어 식별**: 질문이 영단어이면 그것을, 정답이 영단어이면 그것을 "기준 영단어 X"로 잡습니다.

2. **X의 모든 사전 의미 나열**: 영한사전에서 X를 찾았을 때 등재되는 **모든 한국어 번역어**를 떠올립니다. **이 단계에서는 정답지(correctAnswer)에 적힌 표현을 의도적으로 무시하고**, X 자체의 사전 표제어를 0부터 떠올려 다음을 빠짐없이 나열하세요.
   - 다의어의 모든 의미 (단어가 둘 이상의 뜻을 가지면 모두)
   - 명사형·동사형·형용사형·부사형 등 품사 변형
   - 자동사·타동사 의미 (해당 영단어가 자동사·타동사 양쪽으로 쓰이면 두 의미 모두)

   **(중요) 능동·타동 ↔ 자동·피동 변환은 동일 의미로 간주합니다.**
   - X의 사전 의미가 능동/타동의 "~하다/~시키다" 형태이면, 자동/피동 변환형 "~되다/~지다/~해지다"도 X의 사전 의미입니다.
   - 반대로 X의 사전 의미가 자동/피동의 "~되다" 형태이면, 능동/타동 변환형 "~하다/~시키다"도 X의 사전 의미입니다.
   - 즉, 정답이 "~되다"이고 학생이 능동·타동의 다른 한국어 표현으로 답했어도, 그 표현이 X의 능동·타동 의미이면 정답.

   **(중요) 구동사(phrasal verb)의 경우 핵심 동사의 사전 의미도 포함합니다.**
   - 두 단어 이상으로 구성된 영단어(예: "V P" 형태)의 경우, 그 구동사 자체의 사전 의미뿐 아니라 **핵심 동사 V의 사전 의미**(능동/피동 변환 포함)도 X의 사전 의미로 간주합니다.
   - 학생이 핵심 동사 V의 사전 의미(또는 그 능동/피동 변환형)로 답한 경우도 정답.

3. **복수 정답 우선 매칭**: 정답지에 ", " 또는 "|||" 로 구분된 복수 정답이 있으면, 학생 답안이 그 중 어느 하나와도 일치하는지 우선 확인합니다. 일치하면 즉시 정답.

4. **학생 답안 비교**:
   - 학생 답안이 (2)에서 나열한 사전 의미 목록 중 어느 하나와 의미적으로 일치하면 → **정답** (가). reason: "X의 사전 번역어" 또는 "X의 또 다른 사전 의미".
   - 사전 등재 어디에도 정확 일치하지 않지만 X의 핵심 의미가 통하는 한국어 표현(풀어 쓴 표현, 동의어, 의역)이면 → **정답** (나)
   - 학생 답안이 X와 무관한 다른 영단어 Y의 사전 번역어로 더 잘 매핑되면 → **오답** (라)

#### 정답 인정 기준 요약

(가) **사전 번역어 일치 (다의어 포함)**: 학생 답안이 X의 사전 등재 의미 중 어느 하나라도 일치 → 정답
(나) **같은 의미장(semantic field) 표현**: 사전 정확 일치는 없어도 X의 핵심 의미가 통하는 한국어 표현 → 정답

#### 오답 기준

(라) **다른 영단어의 번역어**: 학생 답안을 영어로 역추적했을 때 X와 무관한 다른 영단어 Y가 가장 잘 매핑됨 → 오답
(마) **다른 개념·범주**: X의 의미장에 속하지 않는 별개 개념 → 오답
(바) **사전 미등재 철자·오타·무의미한 문자열** (예: "adaptt", "xyzqpl") → 오답
(사) **고유명사**: 일반 사전 표제어가 아닌 사람 이름·지명 등 → 오답

#### 의미장 판단 가이드 (헷갈릴 때)
1. 학생 답안을 영어로 역추적: 어떤 영단어로 가장 잘 번역되는가?
2. 그 영단어가 X와 동일하거나 X의 다의어 중 하나와 일치하면 → (가) 또는 (나) → 정답
3. 그 영단어가 명백히 다른 단어이면 → (라) → 오답

#### 일반 few-shot 예시 (절차 학습용)

**(가) 다의어 사전 번역어 정답**
- 문제 "adapt", 정답 "적응하다", 학생 "적응하다" → isCorrect: true, reason: "정답 일치"
- 문제 "adapt", 정답 "적응하다", 학생 "각색하다" → isCorrect: true, reason: "adapt의 또 다른 사전 번역어"
- 문제 "adapt", 정답 "적응하다", 학생 "조정하다" → isCorrect: true, reason: "adapt의 또 다른 사전 번역어"
- 문제 "effectiveness", 정답 "효과성", 학생 "유효성" → isCorrect: true, reason: "effectiveness의 또 다른 사전 번역어"
- 문제 "effectiveness", 정답 "효과성", 학생 "실효성" → isCorrect: true, reason: "또 다른 사전 번역어"

**(라)/(마) 다른 영단어의 번역어 오답**
- 문제 "adapt", 정답 "적응하다", 학생 "먹다" → isCorrect: false, reason: "무관한 단어"
- 문제 "adapt", 정답 "적응하다", 학생 "변화" → isCorrect: false, reason: "의미 연관일 뿐 다른 개념"
- 문제 "effectiveness", 정답 "효과성", 학생 "속도" → isCorrect: false, reason: "번역어 불일치"

**(바) 오타·미등재 오답**
- 문제 "adapt", 정답 "적응하다", 학생 "adaptt" → isCorrect: false, reason: "사전 미등재(오타)"

**한→영 방향 (정답이 영어)**
- 문제 "각색하다를 영어로?", 정답 "adapt", 학생 "adapt" → isCorrect: true, reason: "정답 일치"

**번역 문항 아님 → 이 섹션 적용 안 함**
- 문제 "다음 문장을 해석하시오: ...", 정답 "~라는 의미", 학생 "adapt" → 일반 관대 규칙 적용
`;

// ── 채점 규칙(순수 함수 — test/wordgrade.test.mjs) ────────────────────────────
const WG_POS = /\[(명사|동사|형용사|부사|전치사|접속사|대명사|감탄사|관사|자동사|타동사|명|동|형|부|전|접|대|감|관)\]/g;
const WG_STUBS = ['하다', '되다', '시키다', '있다', '없다', '것', '함', '됨', '~하다', '~되다'];   // 괄호를 떼고 어미만 남은 것은 뜻이 아니다
const wgSp = (s) => String(s || '').replace(/\s+/g, ' ').trim();
/** `동반[동행]하다` → 동반하다 · 동행하다 */
function wgAlt(text) {
  const m = text.match(/^(.*?)\[([^\]]+)\](.*)$/);
  if (!m) return [text];
  const t = m[1].match(/(\S+)\s*$/);
  let rep = wgSp(m[2] + m[3]);
  if (t) { const stem = t[1].length > m[2].length ? t[1].slice(0, t[1].length - m[2].length) : ''; rep = wgSp(m[1].slice(0, m[1].length - t[0].length) + stem + m[2] + m[3]); }
  return wgAlt(wgSp(m[1] + m[3])).concat(wgAlt(rep));
}
/** 정답 한 칸 → 정답 후보들. `; , / | \` 에서 가르되 괄호 안은 안 가른다 — "(열, 소리 등을) 전달하다" 의 "소리" 가 정답이 되면 안 된다 */
function wgCands(answer) {
  const s = String(answer || '').replace(WG_POS, ';'), parts = [], out = [];
  let cur = '', depth = 0;
  for (const ch of s) {
    if (ch === '(' || ch === '[') depth++; else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    if (!depth && ';,/|\\'.indexOf(ch) >= 0) { parts.push(cur); cur = ''; } else cur += ch;
  }
  parts.push(cur);
  parts.map((p) => p.trim()).filter(Boolean).forEach((p) => wgAlt(p).filter(Boolean).forEach((x) => {
    out.push(x);
    if (/\([^)]*\)/.test(x)) { const bare = wgSp(x.replace(/\([^)]*\)/g, ' ')); if (bare) out.push(bare); }
  }));
  return Array.from(new Set(out)).filter((x) => WG_STUBS.indexOf(x) < 0);
}
const wgNorm = (s) => String(s || '').normalize('NFC').trim().toLowerCase().replace(/\s+/g, '').replace(/[()[\]{}]/g, '');
const wgHead = (w) => String(w || '').trim().toLowerCase().replace(/\s+/g, ' ');       // 보조 사전의 열쇠
const wgHangul = (s) => /[가-힣]/.test(String(s || ''));
const wgEng = (s) => { const t = String(s || '').trim(); return /^[A-Za-z][A-Za-z0-9\s'’\-.~()/]*$/.test(t) && t.split(/\s+/).length <= 6; };
const wgMeans = (dict, w) => wgCands((dict && dict[wgHead(w)]) || '');
/** 글자만 보고 맞은 답인가. dict = { 표제어: 뜻 } */
function wgExact(s, a, q, dict) {
  const n = wgNorm(s); if (!n) return false;
  const c = wgCands(a); if (wgEng(q)) c.push(...wgMeans(dict, q));
  if (c.some((x) => wgNorm(x) === n)) return true;
  // 한글 뜻을 주고 영어를 쓰는 문항 — 다른 영어 단어여도 사전 뜻이 문제의 뜻과 같으면 맞다
  if (!wgHangul(q) || !wgEng(a) || !wgEng(s)) return false;
  const mine = wgMeans(dict, s).map(wgNorm);
  return wgCands(q).map(wgNorm).some((x) => x && mine.indexOf(x) >= 0);
}
/** AI 에 주는 정답 — 정답지의 뜻과 사전의 뜻을 ||| 로 잇는다 */
function wgAiAnswer(a, q, dict) { const c = wgCands(a); if (wgEng(q)) c.push(...wgMeans(dict, q)); return Array.from(new Set(c)).join('|||') || a; }
/** 보조 사전 — 앱이 켤 때 받아 둔 우리 단어장(지문별 단어 + 기타 단어장)을 { 표제어: 뜻 } 하나로. 같은 낱말이 여러 곳에 있으면 뜻을 잇는다 */
function wgDictOf(vocab, etc) {
  const m = new Map(), out = Object.create(null);   // 낱말 'constructor' 도 있어서 맨 객체를 안 쓴다
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach((w) => { const k = wgHead(w && w.en), ko = String((w && w.ko) || '').trim(); if (!k || !ko) return; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(ko); });
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(vocab); walk(etc); m.forEach((v, k) => { out[k] = Array.from(v).join('; '); });
  return out;
}
/** 채점. ask(questions) → [{ id, isCorrect, reason }]. prev 에서 사람이 매긴 O·X(hand)와 같은 엄격도로 받은 AI 판정(ai)은 문제·정답·답이 그대로면 다시 안 묻는다.
 *  AI 답이 하나라도 빠지면 던진다 — 모르는 것을 오답으로 두지 않는다. */
async function wgGrade(items, read, strict, dict, ask, prev) {
  const old = new Map((prev || []).filter((r) => r.hand || (r.ai && r.ai === strict)).map((r) => [r.no, r])), need = [];
  const out = items.map((it) => {
    const s = String((read || {})[it.no] == null ? '' : read[it.no]).trim() || WG_BLANK, r = { no: it.no, q: it.q, a: it.a, s, ok: false, why: '' };
    const h = old.get(it.no); const same = h && h.s === s && h.a === it.a && h.q === it.q;
    if (same && h.hand) return Object.assign(r, { ok: h.ok, why: h.why, hand: true });
    if (s === WG_BLANK || s === WG_UNREAD) return r;
    if (wgExact(s, it.a, it.q, dict)) { r.ok = true; return r; }
    if (same) return Object.assign(r, { ok: h.ok, why: h.why, ai: h.ai });
    if (strict !== 'strict') need.push(r);
    return r;
  });
  if (need.length) {
    const got = new Map((await ask(need.map((r) => ({ id: String(r.no), studentAnswer: r.s, correctAnswer: wgAiAnswer(r.a, r.q, dict), question: r.q })))).map((x) => [String(x.id), x]));
    need.forEach((r) => { const x = got.get(String(r.no)); if (!x || typeof x.isCorrect !== 'boolean') throw new Error(r.no + '번 판정을 받지 못했습니다'); r.ok = x.isCorrect; r.why = String(x.reason || ''); r.ai = strict; });
  }
  return out;
}
const wgScore = (rs) => ({ correct: (rs || []).filter((r) => r.ok).length, total: (rs || []).length });
const wgDone = (p) => !!p.results && !p.error;      // 다시 채점하다 실패하면 results 는 남기고(손으로 고친 O·X) 점수는 내지 않는다
/** AI 가 읽은 정답지 → [{ no, q, a }] 번호 순 */
function wgKeyItems(j) {
  return Object.keys((j && j.answers) || {}).map((k) => { const v = j.answers[k]; return { no: parseInt(k, 10), q: wgSp(v && v.question), a: wgSp(v && typeof v === 'object' ? v.text : v) }; })
    .filter((x) => x.no > 0 && x.a).sort((a, b) => a.no - b.no);
}
/** 쪽들을 n쪽씩 한 사람으로. n = 0 이면 파일 하나가 한 사람. 안 나누어떨어지면 null */
function wgSplit(pages, n) { if (!n) return [pages]; if (pages.length % n) return null; const o = []; for (let i = 0; i < pages.length; i += n) o.push(pages.slice(i, i + n)); return o; }

// ── 그림 ─────────────────────────────────────────────────────────────────────
/** 손글씨가 또렷해지게 흑백으로 — 원래 프로그램의 OpenCV 전처리(흐림 3×3 → 가우시안 적응 이진화 31 · C 12)를 그대로 셈한다 */
function wgBinarize(d, w, h) {
  const n = w * h; let g = new Float32Array(n);
  for (let i = 0; i < n; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  const conv = (src, k) => {
    const r = (k.length - 1) / 2, a = new Float32Array(n), b = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let j = -r; j <= r; j++) v += src[y * w + Math.min(w - 1, Math.max(0, x + j))] * k[j + r]; a[y * w + x] = v; }
    for (let y = 0; y < h; y++) for (let j = -r; j <= r; j++) { const o = Math.min(h - 1, Math.max(0, y + j)) * w, c = k[j + r]; for (let x = 0; x < w; x++) b[y * w + x] += a[o + x] * c; }
    return b;
  };
  g = conv(g, [0.25, 0.5, 0.25]);
  const k = []; for (let i = -15; i <= 15; i++) k.push(Math.exp(-i * i / 50)); const t = k.reduce((a, b) => a + b, 0);
  const m = conv(g, k.map((x) => x / t));
  for (let i = 0; i < n; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = g[i] > m[i] - 12 ? 255 : 0; d[i * 4 + 3] = 255; }
}
const wgJpeg = (cv, q) => new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('그림을 만들지 못했습니다'))), 'image/jpeg', q));
/** 파일 하나 → 쪽마다 JPEG. 큰 사진은 긴 쪽 1800px 로 */
async function wgPages(file) {
  const name = String(file.name || '').toLowerCase(), cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  const paper = (w, h) => { cv.width = Math.round(w); cv.height = Math.round(h); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); };
  if (file.type === 'application/pdf' || /\.pdf$/.test(name)) {
    const doc = await mcPdfLib().getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise, out = [];
    try {
      for (let i = 1; i <= doc.numPages; i++) { const pg = await doc.getPage(i), vp = pg.getViewport({ scale: 1.5 }); paper(vp.width, vp.height); await pg.render({ canvasContext: ctx, viewport: vp }).promise; out.push(await wgJpeg(cv, 0.88)); }
    } finally { doc.destroy(); }
    return out;
  }
  if (!/^image\//.test(file.type)) throw new Error('PDF나 사진만 올릴 수 있습니다');
  const im = await createImageBitmap(file), z = Math.min(1, 1800 / Math.max(im.width, im.height));
  paper(im.width * z, im.height * z); ctx.drawImage(im, 0, 0, cv.width, cv.height); im.close();
  return [await wgJpeg(cv, 0.88)];
}
/** 스캐너가 준 쪽들 — 사진을 올렸을 때와 같은 크기로 */
async function wgScanPages(list) { const o = []; for (const b of list) o.push((await wgPages(new File([b], 'scan.jpg', { type: 'image/jpeg' })))[0]); return o; }
/** JPEG → AI 에 보낼 흑백 그림(base64) */
async function wgPrep(blob) {
  const im = await createImageBitmap(blob), cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
  const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(im, 0, 0); im.close();
  const px = ctx.getImageData(0, 0, cv.width, cv.height); wgBinarize(px.data, cv.width, cv.height); ctx.putImageData(px, 0, 0);
  return cv.toDataURL('image/jpeg', 0.92).split(',')[1];
}

// ── AI ───────────────────────────────────────────────────────────────────────
async function wgAsk(model, system, parts, think) {
  const res = await illGeminiFetch('wordgrade', model, {
    system_instruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }],
    generationConfig: { temperature: 0, topP: 0.95, maxOutputTokens: 16384, responseMimeType: 'application/json', thinkingConfig: { thinkingBudget: think } },
  }, null, 4);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((j.error && j.error.message) || 'AI 서버 오류 ' + res.status);
  const c = (j.candidates || [])[0] || {}, text = ((c.content && c.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
  if (c.finishReason && c.finishReason !== 'STOP') throw new Error('AI 답이 끝까지 오지 않았습니다 (' + c.finishReason + ')');
  try { return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch (e) { throw new Error('AI 답을 읽지 못했습니다'); }
}
const wgPics = async (blobs) => { const o = []; for (const b of blobs) o.push({ inlineData: { mimeType: 'image/jpeg', data: await wgPrep(b) } }); return o; };
const wgReadKey = async (blobs) => wgAsk(WG_MODEL_KEY, WG_PROMPT_KEY, [{ text: '첨부된 정답지 이미지를 분석하고 정답 구조를 JSON으로 반환해주세요.' }].concat(await wgPics(blobs)), 0);
const wgReadPaper = async (blobs) => wgAsk(WG_MODEL_READ, WG_PROMPT_READ, [{ text: '첨부된 시험지 이미지를 분석하고 학생 답안 구조를 JSON으로 반환해주세요.' }].concat(await wgPics(blobs)), 1024);
const wgJudge = (strict) => async (questions) => (await wgAsk(WG_MODEL_GRADE, WG_PROMPT_COMMON + (strict === 'lenient' ? WG_PROMPT_LENIENT : WG_PROMPT_STANDARD), [{ text: JSON.stringify({ questions }) }], 1024)).results || [];

// ── DB · 저장소 ───────────────────────────────────────────────────────────────
const wgOk = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
let WG_DICT = null;   // 한 번만 만든다
const wgDict = () => WG_DICT || (WG_DICT = wgDictOf(window.VOCAB, window.ETC_VOCAB));
const wgPaths = (dir, blobs) => blobs.map((_, i) => dir + '/' + (i + 1) + '.jpg');
/** 줄을 먼저 만들고(그림 자리를 적어 둔 채) 그림을 올린다 — 거꾸로 하면 중간에 끊겼을 때 주인 없는 그림이 남아 30일 뒤에도 안 지워진다 */
async function wgAdd(table, row, blobs) {
  const made = wgOk(await SB.from(table).insert(row).select().single());
  try { for (let i = 0; i < blobs.length; i++) wgOk(await SB.storage.from('wordtest').upload(row.files[i], blobs[i], { contentType: 'image/jpeg', upsert: true })); }
  catch (e) { await wgDrop(row.files).then(() => SB.from(table).delete().eq('id', row.id)).catch(() => {}); throw e; }   // 그림 없는 줄이 남으면 채점도 못 하고 다시 올리면 둘이 된다
  return made;
}
const wgDrop = async (paths) => { for (let i = 0; i < paths.length; i += 100) wgOk(await SB.storage.from('wordtest').remove(paths.slice(i, i + 100))); };
/** 왼쪽 목록 — 가벼운 칸만, 끝까지. 정답(answer)은 시험을 고를 때 그 줄만 읽는다 */
async function wgExams() {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = wgOk(await SB.from('word_exams').select('id,title,strict,n,created_at').order('created_at', { ascending: false }).order('id').range(from, from + 999)) || [];
    out.push(...rows); if (rows.length < 1000) return out;
  }
}
/** 그 시험에 딸린 스캔 그림 전부 — 시험을 지우기 직전에 DB 에서 다시 읽는다. 화면 목록은 아직 안 왔거나 다른 PC 에서 더 올린 것이 빠져 있을 수 있고, 그러면 줄만 지워지고 그림이 영영 남는다 */
async function wgFilesOf(examId) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = wgOk(await SB.from('word_papers').select('files').eq('exam_id', examId).order('id').range(from, from + 999)) || [];
    rows.forEach((r) => out.push(...(r.files || [])));
    if (rows.length < 1000) return out;
  }
}
/** 30일 지난 스캔 그림 지우기 — 그림을 먼저 지우고 나서 줄의 files 를 비운다(중간에 끊겨도 다음에 다시 지운다) */
async function wgPurge() {
  const before = new Date(Date.now() - WG_KEEP_DAYS * 86400e3).toISOString();
  for (const t of ['word_papers', 'word_exams']) {
    for (;;) {
      const rows = wgOk(await SB.from(t).select('id,files').lt('created_at', before).neq('files', '[]').limit(200)) || [];
      if (!rows.length) break;
      await wgDrop(rows.flatMap((r) => r.files || []));
      wgOk(await SB.from(t).update({ files: [] }).in('id', rows.map((r) => r.id)));
    }
  }
}
/** 한 사람 채점 — 이미 읽은 답이 있으면 다시 읽지 않는다. 바뀐 칸만 돌려준다 */
async function wgRun(exam, paper, blobs) {
  let read = paper.read; const out = { error: null };
  if (!read) {
    let pics = blobs;
    if (!pics) { if (!paper.files.length) throw new Error('스캔 그림이 지워져 다시 읽을 수 없습니다'); pics = []; for (const p of paper.files) pics.push(wgOk(await SB.storage.from('wordtest').download(p))); }
    const j = await wgReadPaper(pics);
    if (!j.answers || typeof j.answers !== 'object') throw new Error('답을 찾지 못했습니다');
    read = {}; Object.keys(j.answers).forEach((k) => { const n = parseInt(k, 10); if (n > 0) read[n] = wgSp(j.answers[k]); });
    const nm = wgSp(j.studentName); out.read = read; if (!paper.student && nm !== '학생') out.student = nm;
  }
  const items = exam.answer.items, results = await wgGrade(items, read, exam.strict, wgDict(), wgJudge(exam.strict), paper.results);
  return Object.assign(out, { results }, wgScore(results));
}

const WG_HELD = {};   // 시험 id → 스캔했지만 아직 못 올린 쪽들. 종이를 다시 넣지 않게 들고 있는다 — 다른 화면에 다녀와도 남는다
const wgLs = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, v); } catch (e) {} return ''; };

// ── 화면 ─────────────────────────────────────────────────────────────────────
function WgBtn({ K, primary, danger, children, style, ...rest }) {
  return <button type="button" {...rest} style={Object.assign({ height: 32, padding: '0 14px', borderRadius: K.rCtl, fontFamily: 'inherit', fontSize: 13, whiteSpace: 'nowrap', cursor: rest.disabled ? 'default' : 'pointer', opacity: rest.disabled ? 0.6 : 1, transition: K.ease,
    border: primary ? 'none' : '1px solid ' + K.control, background: primary ? K.ink : 'transparent', color: primary ? K.inkText : danger ? K.neg : K.text, fontWeight: primary ? 600 : 400 }, style)}>{children}</button>;
}
/** 저장된 스캔 그림 — 비공개라 내려받아 보여 준다 */
function WgPics({ K, files }) {
  const [urls, setUrls] = useState(null), [err, setErr] = useState('');
  const key = files.join('|');
  useEffect(() => {
    let live = true; const made = []; setUrls(null); setErr('');
    Promise.all(files.map((p) => SB.storage.from('wordtest').download(p).then(wgOk))).then((bs) => { if (!live) return; bs.forEach((b) => made.push(URL.createObjectURL(b))); setUrls(made.slice()); }).catch((e) => { if (live) setErr(e.message); });
    return () => { live = false; made.forEach((u) => URL.revokeObjectURL(u)); };
  }, [key]);
  if (!files.length) return <div style={{ padding: 20, fontSize: 13.5, color: K.muted }}>보관 기간이 지나 스캔 그림을 지웠습니다.</div>;
  if (err) return <div style={{ padding: 20, fontSize: 13.5, color: K.neg }}>스캔 그림을 불러오지 못했습니다 — {err}</div>;
  if (!urls) return <SlLoading />;
  return <>{urls.map((u, i) => <img key={u} src={u} alt={'스캔 ' + (i + 1) + '쪽'} style={{ display: 'block', width: '100%', borderTop: i ? '1px solid ' + K.border : 'none' }} />)}</>;
}
/** 벗어날 때 저장하는 입력칸 */
function WgCell({ K, value, onSave, label, style }) {
  const [v, setV] = useState(value);
  useEffect(() => { setV(value); }, [value]);
  return <input value={v} aria-label={label} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v.trim() !== value) onSave(v.trim()); }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
    style={Object.assign({ width: '100%', boxSizing: 'border-box', height: 32, padding: '0 8px', border: '1px solid ' + K.control, borderRadius: K.rCtl, background: K.surface, color: K.text, fontFamily: 'inherit', fontSize: 13.5 }, style)} />;
}

function WordGradeApp({ dark, userName }) {
  const K = TT(dark);
  const [exams, setExams] = useState(null), [cur, setCur] = useState(null), [papers, setPapers] = useState(null), [openId, setOpenId] = useState(null);
  const [tab, setTab] = useState('papers'), [per, setPer] = useState(1), [onlyX, setOnlyX] = useState(false);
  const [busy, setBusy] = useState(''), [err, setErr] = useState(''), [run, setRun] = useState({});   // run = { 시험지 id: true } — 채점하는 중
  const [scan, setScan] = useState(null), [devs, setDevs] = useState([]), [, redraw] = useState(0);   // scan = '스캔 중' 표시
  const [dup, setDup] = useState(() => wgLs('wg_duplex') === '1'), [devName, setDevName] = useState(() => wgLs('wg_scanner'));
  const keyIn = useRef(null), paperIn = useRef(null), curRef = useRef(null), alive = useRef(true), papersRef = useRef([]), examsRef = useRef([]), runRef = useRef(new Set());
  curRef.current = cur; papersRef.current = papers || []; examsRef.current = exams || [];
  const exam = (exams || []).find((e) => e.id === cur) || null, paper = (papers || []).find((p) => p.id === openId) || null;
  const fail = (what) => (e) => { if (alive.current) setErr(what + ' — ' + ((e && e.message) || e)); };

  useEffect(() => {
    alive.current = true;
    wgExams().then((r) => { if (alive.current) setExams(r); }).catch((e) => { fail('시험을 불러오지 못했습니다')(e); if (alive.current) setExams([]); });
    wgPurge().catch((e) => console.warn('지난 스캔 그림 지우기 실패:', e.message));
    return () => { alive.current = false; };
  }, []);
  useEffect(() => {
    if (!cur) return; let live = true; setPapers(null); setOpenId(null);
    if (!(examsRef.current.find((e) => e.id === cur) || {}).answer) SB.from('word_exams').select('*').eq('id', cur).single().then((r) => { const v = wgOk(r); if (live) merge(examsRef, setExams, cur, v); }).catch((e) => { if (live) { fail('시험을 불러오지 못했습니다')(e); setCur(null); } });
    SB.from('word_papers').select('*').eq('exam_id', cur).order('created_at').limit(1000).then((r) => { if (live) setPapers(wgOk(r) || []); }).catch((e) => { if (live) { fail('시험지를 불러오지 못했습니다')(e); setPapers([]); } });
    return () => { live = false; };
  }, [cur]);

  // 화면을 먼저 바꾸고 저장한다 — 저장을 기다리는 사이 다음 칸을 고쳐도 앞에서 고친 것이 안 사라진다(ref 는 곧바로, 상태는 다음 그림에)
  const merge = (ref, set, id, v) => { ref.current = ref.current.map((x) => (x.id === id ? Object.assign({}, x, v) : x)); if (alive.current) set((x) => x && x.map((y) => (y.id === id ? Object.assign({}, y, v) : y))); };
  const patchExam = async (id, v) => { merge(examsRef, setExams, id, v); wgOk(await SB.from('word_exams').update(v).eq('id', id)); };
  const patchPaper = async (id, v) => { merge(papersRef, setPapers, id, v); wgOk(await SB.from('word_papers').update(v).eq('id', id)); };

  const addExam = async (file) => {
    if (!file || busy) return; setErr(''); setBusy('정답지 읽는 중…');
    try {
      const pages = await wgPages(file), j = await wgReadKey(pages), items = wgKeyItems(j);
      if (!items.length) throw new Error('정답을 찾지 못했습니다');
      const id = crypto.randomUUID(), files = wgPaths('key/' + id, pages);
      const row = await wgAdd('word_exams', { id, title: wgSp(j.title) || String(file.name).replace(/\.[^.]+$/, '').normalize('NFC'), answer: { items }, files, made_by: userName || '' }, pages);
      if (alive.current) { setExams((x) => [row].concat(x || [])); setCur(id); setTab('key'); }
    } catch (e) { fail('정답지를 읽지 못했습니다')(e); }
    if (alive.current) setBusy('');
  };

  /** jobs = [{ paper, blobs }] 를 WG_POOL 씩. 채점하는 사이 정답·엄격도·학생 답이 바뀌면 새 값으로 한 번 더 채점한다(이미 도는 시험지는 겹쳐 돌리지 않고 그쪽이 이어받는다) */
  const grade = async (ex, jobs) => {
    const q = jobs.filter((j) => !runRef.current.has(j.paper.id)); q.forEach((j) => runRef.current.add(j.paper.id));
    const show = () => { if (alive.current) setRun(Object.fromEntries(Array.from(runRef.current).map((id) => [id, true]))); };
    const exNow = () => examsRef.current.find((e) => e.id === ex.id) || ex;
    show();
    const work = async () => {
      for (let j = q.shift(); j; j = q.shift()) {
        const id = j.paper.id; let mine = j.paper;
        const now = () => papersRef.current.find((p) => p.id === id) || mine;
        for (let go = true; go;) {
          const e0 = exNow(), p0 = now(); go = false;
          try {
            const v = await wgRun(e0, p0, j.blobs); mine = Object.assign({}, p0, v);
            await patchPaper(id, v);
            const e1 = exNow(); go = e1.answer !== e0.answer || e1.strict !== e0.strict || now().read !== mine.read;
          } catch (e) { await patchPaper(id, { error: String((e && e.message) || e), correct: null, total: null }).catch(fail('저장하지 못했습니다')); }
        }
        runRef.current.delete(id); show();
      }
    };
    await Promise.all(Array.from({ length: WG_POOL }, work));
  };
  const addPapers = async (list, scanned) => {
    const files = Array.from(list || []), ex = exam; if (!files.length || !ex || busy) return; setErr(''); setBusy('시험지 올리는 중…');
    const jobs = [], bad = [];
    for (const f of files) {
      try {
        const pages = scanned ? await wgScanPages(f.pages) : await wgPages(f), sets = wgSplit(pages, per);
        let up = 0; if (!sets) throw new Error(pages.length + '쪽이라 한 명에 ' + per + '쪽씩 나눌 수 없습니다');
        for (const blobs of sets) {
          const id = crypto.randomUUID(), paths = wgPaths('paper/' + ex.id + '/' + id, blobs);
          const row = await wgAdd('word_papers', { id, exam_id: ex.id, src: String(f.name || '').normalize('NFC'), files: paths }, blobs);
          if (alive.current && curRef.current === ex.id) { papersRef.current = papersRef.current.concat(row); setPapers((x) => (x || []).concat(row)); }
          jobs.push({ paper: row, blobs });
          up += blobs.length; if (scanned) hold(ex.id, up < f.pages.length ? Object.assign({}, f, { pages: f.pages.slice(up) }) : null);   // 올라간 쪽은 빼고 들고 있는다
        }
      } catch (e) { bad.push(String(f.name || '').normalize('NFC') + ': ' + e.message); }
    }
    if (alive.current) { setBusy(''); if (bad.length) setErr((scanned ? '올리지 못했습니다 — ' : '올리지 못한 파일 — ') + bad.join(' / ')); }
    await grade(ex, jobs);
  };
  const held = WG_HELD[cur], hold = (id, f) => { if (f) WG_HELD[id] = f; else delete WG_HELD[id]; if (alive.current) redraw((n) => n + 1); };
  const doScan = async () => {
    const id = cur; if (busy || scan || !exam) return; setErr(''); setScan('스캐너 찾는 중…');
    try {
      const l = await window.desktopScan({ op: 'list' }); if (!l.ok) throw new Error(l.error);
      if (!alive.current) return; setDevs(l.devices);
      if (!l.devices.length) throw new Error('스캐너를 찾지 못했습니다. USB와 전원, 드라이버를 확인해 주세요');
      const d = l.devices.length === 1 ? l.devices[0] : l.devices.find((x) => x.name === devName);
      if (!d) throw new Error('스캐너가 여러 대입니다. 쓸 스캐너를 고르고 다시 눌러 주세요');
      setScan('스캔 중…');
      const r = await window.desktopScan({ op: 'scan', name: d.name, driver: d.driver, duplex: dup, blanks: per !== 1 });
      if (!r.ok || !r.pages.length) throw new Error(r.error || '읽은 쪽이 없습니다');
      const t = new Date(Date.now() + 9 * 3600e3).toISOString(), had = WG_HELD[id], f = { name: '스캔 ' + t.slice(5, 16).replace('-', '.').replace('T', ' ') + (r.blank ? ' (빈 쪽 ' + r.blank + ' 뺌)' : ''), pages: (had ? had.pages : []).concat(r.pages) };   // 걸려서 남겨 둔 쪽이 있으면 그 뒤에 잇는다
      hold(id, f); if (!alive.current) return;
      if (r.error) setErr('중간에 멈췄습니다 — ' + r.error + '. 여기까지 ' + f.pages.length + '쪽을 읽었습니다');   // 어디까지 읽혔는지 사람이 보고 올린다
      setScan(null);
      if (!r.error) await addPapers([f], true);   // 채점까지 기다린다 — 그사이 다음 묶음을 스캔할 수 있으니 이 뒤로는 scan 을 안 건드린다
    } catch (e) { if (alive.current) { setErr((e && e.message) || String(e)); setScan(null); } }
  };
  const again = (ps) => grade(exam, ps.map((p) => ({ paper: p })));
  /** 정답이나 엄격도를 바꾸면 이미 읽은 답으로 다시 채점한다 */
  const changeExam = async (v) => {
    setErr('');
    try { await patchExam(exam.id, v); if (v.answer || v.strict) await again(papersRef.current.filter((p) => p.read)); } catch (e) { fail('저장하지 못했습니다')(e); }
  };
  const setItem = (no, v) => { const a = examsRef.current.find((e) => e.id === exam.id).answer; changeExam({ answer: Object.assign({}, a, { items: a.items.map((it) => (it.no === no ? Object.assign({}, it, v) : it)) }) }); };
  const setAnswer = async (id, no, s) => { const p = papersRef.current.find((x) => x.id === id); try { await patchPaper(id, { read: Object.assign({}, p.read, { [no]: s }) }); await again(papersRef.current.filter((x) => x.id === id)); } catch (e) { fail('저장하지 못했습니다')(e); } };
  const flip = (p, no) => { const results = p.results.map((r) => (r.no === no ? Object.assign({}, r, { ok: !r.ok, hand: true, why: '' }) : r)); patchPaper(p.id, Object.assign({ results }, wgScore(results))).catch(fail('저장하지 못했습니다')); };
  const dropPaper = async (p) => {
    if (!window.confirm((p.student || '이름 없는') + ' 시험지를 지울까요? 되돌릴 수 없습니다.')) return;
    try { await wgDrop(p.files || []); wgOk(await SB.from('word_papers').delete().eq('id', p.id)); setPapers((x) => x.filter((y) => y.id !== p.id)); setOpenId(null); } catch (e) { fail('지우지 못했습니다')(e); }
  };
  const dropExam = async () => {
    if (!window.confirm('「' + exam.title + '」 시험과 채점한 시험지를 모두 지울까요? 되돌릴 수 없습니다.')) return;
    try { await wgDrop((exam.files || []).concat(await wgFilesOf(exam.id))); wgOk(await SB.from('word_exams').delete().eq('id', exam.id)); setExams((x) => x.filter((y) => y.id !== exam.id)); setCur(null); setPapers(null); } catch (e) { fail('지우지 못했습니다')(e); }
  };

  const card = { background: K.surface, border: '1px solid ' + K.border, borderRadius: K.rCard }, num = { fontVariantNumeric: 'tabular-nums' };
  const th = { textAlign: 'left', fontSize: 12, fontWeight: 400, color: K.muted, height: 36, padding: '0 12px', whiteSpace: 'nowrap' }, td = { height: 40, padding: '4px 12px', borderTop: '1px solid ' + K.border, fontSize: 13.5 };
  const seg = (opts, v, on, off) => (<div role="group" style={{ display: 'flex', background: K.raised, borderRadius: K.rCtl, padding: 2 }}>{opts.map(([k, l]) => (
    <button key={k} type="button" aria-pressed={v === k} disabled={off} onClick={() => v !== k && on(k)} style={{ height: 28, padding: '0 12px', border: 'none', borderRadius: 4, cursor: off ? 'default' : 'pointer', fontFamily: 'inherit', fontSize: 13, whiteSpace: 'nowrap', background: v === k ? K.surface : 'transparent', color: v === k ? K.text : K.muted, fontWeight: v === k ? 600 : 400, transition: K.ease }}>{l}</button>))}</div>);
  const sel = { height: 32, minWidth: 130, border: '1px solid ' + K.control, borderRadius: K.rCtl, backgroundColor: K.surface, color: K.text, fontFamily: 'inherit', fontSize: 13.5, padding: '0 28px 0 10px' };
  const working = (papers || []).some((p) => run[p.id]), going = (p) => !!run[p.id] || (!!busy && !p.results && !p.error), failed = (papers || []).filter((p) => !wgDone(p) && !going(p));
  const unread = (p) => (p.results || []).filter((r) => r.s === WG_UNREAD).length;
  const done = (papers || []).filter(wgDone), avg = done.length ? done.reduce((a, p) => a + (p.total ? p.correct / p.total * 100 : 0), 0) / done.length : null;
  const state = (p) => (going(p) ? <span style={{ color: K.muted }}>채점 중…</span> : wgDone(p) ? <b style={{ fontWeight: 600 }}>{p.correct} / {p.total}</b> : <span style={{ color: K.neg }}>채점 실패</span>);

  const detail = () => {
    const p = paper, i = papers.indexOf(p), rows = (p.results || []).filter((r) => !onlyX || !r.ok), off = !!run[p.id];
    return (<>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <WgBtn K={K} onClick={() => setOpenId(null)}>목록</WgBtn>
        <WgBtn K={K} disabled={i <= 0} onClick={() => setOpenId(papers[i - 1].id)}>이전</WgBtn>
        <WgBtn K={K} disabled={i >= papers.length - 1} onClick={() => setOpenId(papers[i + 1].id)}>다음</WgBtn>
        <WgCell key={p.id} K={K} label="학생 이름" value={p.student} onSave={(v) => patchPaper(p.id, { student: v }).catch(fail('저장하지 못했습니다'))} style={{ width: 120, fontWeight: 600 }} />
        <span style={Object.assign({ fontSize: 16 }, num)}>{state(p)}</span>
        <span style={{ flex: 1 }}></span>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, whiteSpace: 'nowrap' }}><input type="checkbox" checked={onlyX} onChange={(e) => setOnlyX(e.target.checked)} style={{ accentColor: K.ink }} />틀린 것만</label>
        <WgBtn K={K} danger disabled={off} onClick={() => dropPaper(p)}>삭제</WgBtn>
      </div>
      <div data-mstack="" style={{ flex: 1, minHeight: 0, display: 'flex', gap: 12 }}>
        <div style={Object.assign({ flex: 1, minWidth: 0, overflow: 'auto' }, card)}><WgPics K={K} files={p.files || []} /></div>
        <div style={Object.assign({ flex: 1, minWidth: 0, overflow: 'auto' }, card)}>
          {!wgDone(p) && !(off && p.results) ? <div style={{ padding: 20, fontSize: 13.5 }}>{off ? <SlLoading text="채점 중…" /> : <><div style={{ color: K.neg, marginBottom: 12 }}>채점하지 못했습니다{p.error ? ' — ' + p.error : ''}</div><WgBtn K={K} primary onClick={() => again([p])}>다시 채점</WgBtn></>}</div>
            : <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 72 }}><thead><tr><th style={th}>번호</th><th style={th}>문제 · 정답</th><th style={th}>학생 답</th><th style={th}>채점</th></tr></thead><tbody>
              {rows.map((r) => (<tr key={r.no}>
                <td style={Object.assign({}, td, num, { color: K.muted })}>{r.no}</td>
                <td style={td}><div>{r.q}</div><div style={{ color: r.q ? K.muted : K.text, fontSize: r.q ? 12 : 13.5 }}>{r.a}</div></td>
                <td style={Object.assign({}, td, { width: '38%' })}><WgCell K={K} label={r.no + '번 학생 답'} value={r.s} onSave={(v) => setAnswer(p.id, r.no, v)} style={r.s === WG_UNREAD ? { borderColor: K.warn } : null} />{r.why && !r.ok && <div style={{ fontSize: 12, color: K.muted, padding: '2px 8px' }}>{r.why}</div>}</td>
                <td style={td}><button type="button" aria-label={r.no + '번 ' + (r.ok ? '맞음' : '틀림')} disabled={off} onClick={() => flip(p, r.no)} style={{ width: 32, height: 32, borderRadius: K.rCtl, border: '1px solid ' + K.control, background: 'transparent', cursor: 'pointer', fontSize: 16, fontWeight: 600, color: r.ok ? K.pos : K.neg }}>{r.ok ? 'O' : 'X'}</button></td>
              </tr>))}
            </tbody></table>}
        </div>
      </div>
    </>);
  };

  return (
    <div data-root="" style={{ height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', padding: 20, background: K.ground, color: K.text }}>
      <input ref={keyIn} type="file" hidden accept=".pdf,image/*" data-wg="key" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; addExam(f); }} />
      <input ref={paperIn} type="file" hidden multiple accept=".pdf,image/*" data-wg="papers" onChange={(e) => { const f = Array.from(e.target.files); e.target.value = ''; addPapers(f); }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <h1 style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>단어시험 채점</h1>
        {(busy || scan) && <span role="status" style={{ fontSize: 13, color: K.muted }}>{busy || scan}</span>}
      </div>
      {err && <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 12, border: '1px solid ' + K.neg, color: K.neg, borderRadius: K.rCard, padding: '8px 12px', fontSize: 13.5, marginBottom: 12 }}><span style={{ flex: 1 }}>{err}</span><WgBtn K={K} onClick={() => setErr('')}>닫기</WgBtn></div>}
      <div data-mstack="" style={{ flex: 1, minHeight: 0, display: 'flex', gap: 16 }}>
        <div data-mpane="" style={Object.assign({ flex: 'none', width: 240, boxSizing: 'border-box', padding: 8, overflowY: 'auto' }, card)}>
          <WgBtn K={K} primary={!exam} disabled={!!busy} style={{ width: '100%', marginBottom: 8 }} onClick={() => keyIn.current.click()}>정답지 올리기</WgBtn>
          {!exams ? <SlLoading /> : exams.map((e) => (
            <button key={e.id} type="button" aria-pressed={e.id === cur} onClick={() => { setCur(e.id); setTab('papers'); }} title={e.title} style={{ display: 'block', width: '100%', boxSizing: 'border-box', textAlign: 'left', border: 'none', borderRadius: K.rCtl, padding: '8px 10px', cursor: 'pointer', fontFamily: 'inherit', color: K.text, background: e.id === cur ? K.active : 'transparent', transition: K.ease }}>
              <div style={{ fontSize: 13.5, fontWeight: e.id === cur ? 600 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.title}</div>
              <div style={Object.assign({ fontSize: 12, color: K.muted, marginTop: 2 }, num)}>{new Date(Date.parse(e.created_at) + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '.')} · {e.n}문항</div>
            </button>))}
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          {!exam ? <div style={Object.assign({ padding: 20, fontSize: 14, color: K.muted }, card)}>{exams && !exams.length ? '채점한 시험이 없습니다.' : '시험을 고르세요.'}</div> : !exam.answer ? <SlLoading /> : paper ? detail() : <>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <WgCell key={exam.id} K={K} label="시험 이름" value={exam.title} onSave={(v) => v && changeExam({ title: v })} style={{ flex: '1 1 200px', width: 'auto', minWidth: 160, fontSize: 14, fontWeight: 600 }} />
              {seg([['papers', '학생'], ['key', '정답']], tab, setTab)}
              {seg(WG_STRICT, exam.strict, (v) => changeExam({ strict: v }), working)}
              <WgBtn K={K} danger disabled={working || !!busy} onClick={dropExam}>삭제</WgBtn>
            </div>
            {tab === 'key' ? <div style={Object.assign({ flex: 1, minHeight: 0, overflow: 'auto' }, card)}>
              <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 72 }}><thead><tr><th style={th}>번호</th><th style={th}>문제</th><th style={th}>정답</th></tr></thead><tbody>
                {exam.answer.items.map((it) => (<tr key={it.no}><td style={Object.assign({}, td, num, { color: K.muted, width: 40 })}>{it.no}</td>
                  <td style={td}><WgCell K={K} label={it.no + '번 문제'} value={it.q} onSave={(v) => setItem(it.no, { q: v })} /></td>
                  <td style={td}><WgCell K={K} label={it.no + '번 정답'} value={it.a} onSave={(v) => v && setItem(it.no, { a: v })} /></td></tr>))}
              </tbody></table>
            </div> : <>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <select aria-label="한 명의 쪽수" value={per} onChange={(e) => setPer(Number(e.target.value))} style={sel}>
                  <option value={1}>한 명에 1쪽</option><option value={2}>한 명에 2쪽</option><option value={3}>한 명에 3쪽</option><option value={4}>한 명에 4쪽</option><option value={0}>파일 하나가 한 명</option>
                </select>
                <WgBtn K={K} primary disabled={!!busy || !!scan || !papers} onClick={() => paperIn.current.click()}>학생 시험지 올리기</WgBtn>
                {window.desktopScan && <>
                  <select aria-label="스캔할 면" value={dup ? '1' : ''} disabled={!!scan} onChange={(e) => { setDup(!!e.target.value); wgLs('wg_duplex', e.target.value); }} style={Object.assign({}, sel, { minWidth: 84 })}><option value="">단면</option><option value="1">양면</option></select>
                  {devs.length > 1 && <select aria-label="스캐너" value={devs.some((d) => d.name === devName) ? devName : ''} disabled={!!scan} onChange={(e) => { setDevName(e.target.value); wgLs('wg_scanner', e.target.value); }} style={Object.assign({}, sel, { maxWidth: 220 })}><option value="" disabled>스캐너 고르기</option>{devs.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}</select>}
                  <WgBtn K={K} disabled={!!busy || !!scan || !papers} onClick={doScan}>{held ? '이어서 스캔' : '스캔'}</WgBtn>
                  {scan && <WgBtn K={K} onClick={() => window.desktopScan({ op: 'stop' })}>멈추기</WgBtn>}
                </>}
                {held && !scan && !busy && <><WgBtn K={K} onClick={() => { setErr(''); addPapers([held], true); }}>스캔한 {held.pages.length}쪽 올리기</WgBtn><WgBtn K={K} onClick={() => { hold(cur, null); setErr(''); }}>버리기</WgBtn></>}
                {failed.length > 0 && <WgBtn K={K} onClick={() => again(failed)}>실패한 {failed.length}명 다시 채점</WgBtn>}
                <span style={{ flex: 1 }}></span>
                {avg != null && <span style={Object.assign({ fontSize: 13.5 }, num)}>{done.length}명 · 평균 <b style={{ color: K.hue, fontWeight: 600 }}>{avg.toFixed(1)}점</b></span>}
              </div>
              <div style={Object.assign({ flex: 1, minHeight: 0, overflow: 'auto' }, card)}>
                {!papers ? <SlLoading /> : !papers.length ? <div style={{ padding: 20, fontSize: 14, color: K.muted }}>올린 시험지가 없습니다.</div>
                  : <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 72 }}><thead><tr><th style={th}>이름</th><th style={th}>맞은 개수</th><th style={th}>점수</th><th style={th}>못 읽은 답</th><th style={th}>파일</th></tr></thead><tbody>
                    {papers.map((p) => (<tr key={p.id} tabIndex={0} onClick={() => setOpenId(p.id)} onKeyDown={(e) => { if (e.key === 'Enter') setOpenId(p.id); }} style={{ cursor: 'pointer' }}>
                      <td style={Object.assign({}, td, { fontWeight: 600, whiteSpace: 'nowrap', color: p.student || run[p.id] ? K.text : K.warn })}>{p.student || (run[p.id] ? '' : '이름 없음')}</td>
                      <td style={Object.assign({}, td, num)}>{state(p)}</td>
                      <td style={Object.assign({}, td, num, { whiteSpace: 'nowrap' })}>{wgDone(p) && p.total ? Math.round(p.correct / p.total * 100) + '점' : ''}</td>
                      <td style={Object.assign({}, td, num, { color: K.warn })}>{unread(p) ? unread(p) + '개' : ''}</td>
                      <td style={Object.assign({}, td, { color: K.muted, fontSize: 12, wordBreak: 'break-all' })}>{p.src}</td>
                    </tr>))}
                  </tbody></table>}
              </div>
            </>}
          </>}
        </div>
      </div>
    </div>
  );
}
