# Topic accuracy — 2026-11-30

Haiku 5.5 = `posts.topic` (classifier in production) · keyword = fallback rules · reference = Sonnet 5.5 with the **same prompt** (`post_judge`, random LLM-labeled posts of the last 90 days).
**Summary:** Sonnet judge n 300: Haiku 87.7% · keyword 77.0%  → ≥ 85%: keep the prompt

Agreement with Sonnet is not ground truth: both models share the prompt, so prompt blind spots are not visible here.

## Haiku vs Sonnet 5.5 (judge) (n = 300)

| classifier | accuracy vs Sonnet |
|---|---|
| **Haiku 5.5 (LLM)** | **87.7%** |
| keyword rules | 77.0% |
| Haiku, conf ≥ 0.7 (n 220) | 95.0% |
| Haiku, conf < 0.7 (n 80) | 67.5% |

### Confusion — Sonnet vs Haiku

| Sonnet ↓ / Haiku → | politics | grok_xai | spacex | tesla | x_platform | other | reaction | n | recall |
|---|---|---|---|---|---|---|---|---|---|
| **politics** | 47 | · | 3 | · | · | 1 | · | 51 | 92% |
| **grok_xai** | · | 57 | 1 | · | 1 | 2 | 2 | 63 | 90% |
| **spacex** | 1 | 2 | 69 | · | · | 2 | · | 74 | 93% |
| **tesla** | · | · | · | 31 | · | · | · | 31 | 100% |
| **x_platform** | · | · | · | · | 5 | · | · | 5 | 100% |
| **other** | 2 | 3 | 3 | 3 | 1 | 21 | 6 | 39 | 54% |
| **reaction** | · | · | 1 | · | 1 | 2 | 33 | 37 | 89% |
| precision | 94% | 92% | 90% | 91% | 62% | 75% | 80% | | |

### Confusion — Sonnet vs keyword

| Sonnet ↓ / keyword → | politics | grok_xai | spacex | tesla | x_platform | other | reaction | n | recall |
|---|---|---|---|---|---|---|---|---|---|
| **politics** | 29 | 1 | 3 | · | · | 17 | 1 | 51 | 57% |
| **grok_xai** | · | 49 | 4 | · | · | 4 | 6 | 63 | 78% |
| **spacex** | · | 1 | 66 | · | · | 5 | 2 | 74 | 89% |
| **tesla** | 1 | 1 | · | 26 | · | 3 | · | 31 | 84% |
| **x_platform** | · | · | · | · | 1 | 4 | · | 5 | 20% |
| **other** | 2 | 4 | 2 | 1 | · | 28 | 2 | 39 | 72% |
| **reaction** | · | · | · | · | · | 5 | 32 | 37 | 86% |
| precision | 91% | 88% | 88% | 96% | 100% | 42% | 74% | | |

### Haiku ≠ Sonnet: top 20 (highest Haiku confidence first)

| Sonnet | Haiku (conf) | tag | post |
|---|---|---|---|
| politics | spacex (0.85) | Starlink Ukraine | Starlink’s Acceptable Use Policy explicitly prohibits remotely controlling drones. Zelensky himself acknowledged using Starlink for mid-rang |
| grok_xai | spacex (0.80) | Colossus 2 Data Center | SpaceX has introduced a new website for its AI training clusters in Tennessee/Mississippi. New info: • Tesla Megapacks will provide 3.3 GWh  |
| politics | spacex (0.80) | Trump Accounts SpaceX Stock | A BIG THANK YOU to our legendary friend, @ElonMusk, for his incredible generosity in giving SpaceX Stock to millions of American children th |
| politics | spacex (0.80) | Starlink Military Use | Ukraine would have been overrun 10 times over if not for Musk giving them Starlink early on and denying Russia Starlink. The whole idea that |
| other | spacex (0.75) | Prufrock Tunnel Boring | Prufrock-5 finishing a test-tunnel in Bastrop, Texas. The ~900,000 lb boring machine will re-launch in November. https://video.twimg.com/amp |
| other | reaction (0.70) | Reaction | That’s what she said |
| politics | other (0.70) | MIT Mtor Case | > be a high-flying MIT scientist > discover mTOR > expected to win a Nobel Prize some day > have consensual relationship with younger female |
| spacex | grok_xai (0.70) | Nvidia Grok Compute | 🛰️ @elonmusk wants 10 gigawatts of compute by the end of 2027. @JensenHuang says Nvidia now counts @SpaceX alongside its cloud provider cust |
| spacex | other (0.70) | City LED Lighting | I have spent 23 years documenting the global LED transition of city lighting from space. Across my 4 missions to the ISS, I have photographe |
| spacex | politics (0.70) | Trump Accounts | Robert and I are thrilled that our gift of over 2 million shares of SpaceX stock will be distributed to children’s Trump accounts in Decembe |
| other | politics (0.70) | Billionaire Wealth | When Elon Musk became the world’s first trillionaire, people got mad. How much money should any one person have? https://www.johnstossel.com |
| other | tesla (0.60) | Tesla Argentina | Launching in Argentina later this month |
| spacex | grok_xai (0.60) | Anthropic SpaceX Compute | Dario Amodei on SpaceX compute: “We’re finding that compute to be high quality. We’re enjoying working with SpaceX” SORKIN: “One of the part |
| other | reaction (0.60) | Reaction | This is not AI 😂 |
| other | reaction (0.60) | Reaction | Counting bumblebees one-by-one 😂 |
| other | spacex (0.60) | Terafab Partnership | BREAKING: Intel CEO Lip-Bu Tan confirms the company will continue working with Elon Musk on Terafab. He made the comments in Tokyo today, re |
| other | tesla (0.60) | Roadster Flying | We really got flying cars before GTA 6 https://pbs.twimg.com/media/HUyhXh4WIAA1gyl.jpg |
| grok_xai | other (0.60) | Superintelligence Future | In the age of super intelligence, the current standards of living will look medieval. The problems that society worries about right now will |
| other | reaction (0.60) | Reaction | This is where the smart people are |
| other | grok_xai (0.60) | Neuralink Voice Trial | Through the VOICE trial, Terry is using his Neuralink implant to help fine-tune a brain-to-voice interface for himself and others who can’t  |

