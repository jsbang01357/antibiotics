# 항생제 키우기

[플레이](https://games.jisong.dev/antibiotics) · [지송 오락실](https://games.jisong.dev/)

환자에게서 날아오는 세균을 그 균에 듣는 항생제로 막는 공부용 게임이다.

## 규칙

- 약 하나가 화면에서 그 약이 듣는 균을 모두 맞힌다. 대체약이나 일부 균주에만 듣는 약은 두 번 맞혀야 한다.
- 스펙트럼이 넓은 약일수록 내성 게이지가 많이 찬다. 가득 차면 체력 1칸을 잃고 그 약이 9초 동안 잠긴다.
- 가장 좁은 약으로 맞히면 ‘딱 맞는 처방’이다. 내성이 덜 쌓이고 연속 점수가 붙는다.
- 헛방이면 1.6초 동안 처방할 수 없고 맨 앞 균이 빨라진다.
- 감기 바이러스와 O157은 ‘수액·휴식’으로 막는다. O157이 있을 때 항생제를 쓰면 독소가 터진다.
- 약은 맞게 쓴 횟수만큼 레벨이 올라 준비가 빨라진다.

7단계와 끝없는 밤샘 당직(4단계를 깨면 열림)이 있다. 주소에 `?all`을 붙이면 모든 단계가 열린다.

## 데이터

균 29종과 약 20종은 [data.js](src/data.js)에 있다. 항생제 스펙트럼 표(github.com/aetherist/antibiogram), KMLE 항생제 리뷰 발표 자료, 알렌 감염 파트를 근거로 했다. 자료끼리 다르거나 내성이 흔한 칸은 `weak`(두 번 맞혀야 함)로 두었다. 고칠 때는 [game.test.ts](tests/engine/game.test.ts)의 사실 표도 함께 본다.

## 개발

```bash
npm install
npm run dev        # http://127.0.0.1:5175/antibiotics.html
npm run simulate   # 봇 네 종류로 단계별 난이도 확인
npm test
npm run test:e2e
```

저장 키는 `antibiotics:progress:v1`, 홈이 읽는 요약은 `jisong-arcade:record:antibiotics`이다.

`npm run test:e2e`는 빌드한 결과를 로컬 Worker에서 검사한다.

## 배포

`npm run deploy`는 `games.jisong.dev/antibiotics*`만 바꾼다. 나머지 주소는 오락실 홈과 다른 게임 레포가 맡는다. 되돌리려면 이 Worker의 경로를 지우고 홈의 게임 목록에서 뺀다. 표지는 홈 레포에 있다.
