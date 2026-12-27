# 수익화 설정 — Pay-Per-Event (`site-audited`)

코드의 단일 기준은 `src/pricing.js`다. 아래 값은 Apify Console → **Publishing → Monetization → Set up monetization**에서 그대로 입력한다.

## 1. 이벤트 설계

| 항목 | 값 |
|---|---|
| 가격 모델 | **Pay per event (PPE)** |
| Primary event | `site-audited` — **$0.004** / 1건 |
| 이벤트 제목 | `Site audited` |
| 이벤트 설명 | `One website fully audited: SEO/mobile/security checks, public business contacts & social profiles, 0-100 lead score and improvement opportunities. Skipped (robots.txt) or unreachable sites are free.` |
| 티어별 가격 (권장) | FREE $0.004 · BRONZE $0.004 · SILVER $0.0036(−10%) · GOLD $0.0032(−20%) |
| 합성 이벤트 | `apify-actor-start` **유지** / `apify-default-dataset-item` **삭제 또는 $0** |
| 최소 max cost per run | **$0.02** (약 5건) |
| Users absorb platform costs | **끄기** (켜면 품질 점수·전환율 하락) |

### 과금 기준 (코드가 실제로 charge하는 시점)

- `auditStatus === "audited"` — 홈페이지 HTTP 응답을 받아 점수·기회 배열이 담긴 레코드를 **데이터셋에 저장한 직후** `Actor.charge({ eventName: 'site-audited', count: 1 })` 호출. 4xx/5xx 사이트도 "깨진 사이트 = 영업 리드"로서 1건 과금.
- `skipped` (`robots.txt` 차단) · `error` (타임아웃·DNS·SSRF 차단·리다이렉트 과다·잘못된 URL) · 입력 오류 레코드 → `chargeable: false`, **과금 없음**.
- `eventChargeLimitReached === true`를 받으면 새 URL 스케줄링을 즉시 중단한다.

### 무료 티어 25건

`src/main.js`는 `APIFY_USER_IS_PAYING !== "1"`인 사용자(무료 플랜)에게 **실행당 첫 25건의 `site-audited`를 무료**로 처리한다(그 다음부터 charge). 즉:

| 사용자 | 25건 실행 | 100건 실행 | 1,000건 실행 |
|---|---|---|---|
| 무료 플랜 (FREE) | 0건 과금 | 75건 과금 | 975건 과금 |
| 유료 플랜 | 25건 과금 | 100건 과금 | 1,000건 과금 |

무료 사용자는 Apify 수익 계산에서 제외되며(플랫폼 비용은 Apify 부담), 무료 체험을 충분히 하게 해 유료 전환을 높이는 장치다. README·입력 설명에도 이 내용을 명시해 "조용한 제한"으로 보이지 않게 한다.

## 2. 수익 계산 예시

`수익 = 0.8 × 이벤트 매출 − 플랫폼 사용료` (프록시 0원, 외부 유료 API 0개, 256~512MB·사이트당 수십 ms 수준이라 플랫폼 사용료는 1,000건당 몇 센트)

| 규모 | 매출 | 크리에이터 몫(80%) | 비고 |
|---|---|---|---|
| 1,000곳 | $4.00 | $3.20 − 플랫폼 사용료 | 동종 리드 Actor $0.01~$0.06/건 대비 3~15배 저렴 |
| 5,000곳 | $20.00 | $16.00 − 사용료 | PayPal/Wise 최소 지급액 $20 매출선 도달 |
| 10,000곳 | $40.00 | $32.00 − 사용료 | |
| 50,000곳 | $200.00 | $160.00 − 사용료 | |

- 최소 지급액: PayPal/Wise **$20** (미달 시 이월, 12개월 연속 미달 시 소멸). 은행 송금 $100.
- 지급 일정: 매월 11일 인보이스 → 21~25일 지급. KYC 미완료 시 이월되므로 Payouts에서 신원 확인·PayPal/Wise를 먼저 완료.

## 3. Console 입력 순서 (요약)

1. Publishing → Monetization → **Set up monetization**
2. Pricing: Store 할인 적용(또는 동일 가격)
3. **Primary event**: `site-audited`
4. Default events: `apify-actor-start` 유지, `apify-default-dataset-item` 삭제
5. Additional events 추가:
   - Event name: `site-audited`
   - Event title: `Site audited`
   - Description: 위 표의 설명
   - Price: **$0.004** (FREE·BRONZE), SILVER $0.0036, GOLD $0.0032
6. Advanced options: Minimal max cost per run **$0.02**, "Users absorb platform costs" **OFF**
7. Summary 확인 → **Finish monetization setup**
8. Publishing → **Publish to Store**

## 4. 첫 구매자를 위한 Store 문구 팁

- 제목/설명에 구매자가 검색하는 말을 넣는다: `local business website audit`, `SEO audit`, `lead qualifier`, `website contact extractor`, `social profile extractor`, `LocalBusiness JSON-LD`, `small business lead list`.
- 입력 예시는 실제로 성공하는 URL(`https://example.com`)로 prefill되어 있다.
- 가격은 "**$4 per 1,000 websites**"로 요약해 경쟁(결과당 $0.01~$0.06) 대비 가격 우위를 강조한다.
- README의 출력 예시·개선 제안(`opportunities`) 표·법적 고지를 그대로 Store 페이지에 노출한다.
