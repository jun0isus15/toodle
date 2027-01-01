/** 게임 목록(content/games.json)의 규칙과 카드 모양. 사이트 빌드와 온라인 관리 화면이 함께 쓴다. */

const text = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max;
const pairs = (v, max) => Array.isArray(v) && v.length <= 12 && v.every((p) => Array.isArray(p) && p.length === 2 && p.every((s) => text(s, max)));

/** 잘못된 점을 사람이 읽을 문장으로 돌려준다. 없으면 빈 배열. */
export function problemsIn(games) {
  if (!Array.isArray(games)) return ['게임 목록이 올바르지 않습니다.'];
  const out = [];
  games.forEach((g, i) => {
    const who = text(g?.name, 40) ? g.name : `${i + 1}번째 게임`;
    const need = (ok, msg) => ok || out.push(`${who}: ${msg}`);
    need(text(g?.name, 40), '이름을 40자 안으로 적어 주세요.');
    need(/^[a-z0-9][a-z0-9-]*$/.test(g?.slug), '주소는 영어 소문자, 숫자, - 만 쓸 수 있습니다.');
    need(games.findIndex((o) => o?.slug === g?.slug) === i, '같은 주소의 게임이 이미 있습니다.');
    need(text(g?.line, 80), '한 줄 설명을 80자 안으로 적어 주세요.');
    need(/^\/img\/[\w-]+\.(webp|jpg)$/.test(g?.image?.src) && g.image.width > 0 && g.image.height > 0, '대표 이미지를 골라 주세요.');
    need(text(g?.image?.alt, 120), '이미지 설명을 120자 안으로 적어 주세요.');
    need(pairs(g?.facts, 60), '특징의 빈칸을 채우거나 그 줄을 지워 주세요. (한 칸 60자까지)');
    need(pairs(g?.how, 200), '게임 방법의 빈칸을 채우거나 그 줄을 지워 주세요. (한 칸 200자까지)');
    need(typeof g?.hidden === 'boolean', '보이기 설정이 올바르지 않습니다.');
  });
  return out;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const card = ({ slug, name, line, image, facts, how }) => `            <article class="card">
              <header>
                <h2>${esc(name)}</h2>
                <p>${esc(line)}</p>
              </header>
              <div class="shot full"><img src="${esc(image.src)}" width="${Number(image.width)}" height="${Number(image.height)}" alt="${esc(image.alt)}" /></div>
              <div class="text">
                <dl>
${facts.map(([k, v]) => `                  <div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>\n`).join('')}                </dl>
                <a class="btn red" href="/games/${esc(slug)}/">${esc(name)} 하기</a>
${how.length ? `                <div class="how">
                  <h3>게임 방법</h3>
                  <table>
${how.map(([k, v]) => `                    <tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>\n`).join('')}                  </table>
                </div>
` : ''}              </div>
            </article>
`;

export const cardsFor = (games) => games.filter((g) => !g.hidden).map(card).join('');
