const esc = value => String(value).replace(/[&<>"']/g, part =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[part]);

function iso(x, y, heat = false) {
  return `<g transform="translate(${x},${y}) scale(.88)" class="iso ${heat ? 'job-iso' : ''}">
    <path class="base" d="M-46 6 0-20 46 6 0 32Z M-46 6v7L0 40l46-27V6"/>
    <path class="face-left" d="m-29-24 29 17v29L-29 5Z"/>
    <path class="face-right" d="M0-7 29-24V5L0 22Z"/>
    <path class="roof" d="m-29-24 29-17 29 17L0-7Z"/>
    <path class="ridges" d="m-19-30 29 17m-18-23 29 17M9-6v17m9-22V5m-39-22v15m7-11v15"/>
  </g>`;
}

const short = value => value.length > 21 ? value.slice(0, 20) + '…' : value;

export function drawMap(scenario, result, selection, fallback) {
  const pools = scenario.pools;
  const depotY = pools.length === 1 ? [203] : pools.length === 2 ? [136, 272] : [99, 205, 311];
  const jobY = [147, 265];
  if (fallback) {
    return `<div class="route-table">${pools.map((pool, i) =>
      `<div><strong>${esc(pool.name)}</strong>${scenario.jobs.map((job, j) => {
        const ready = result?.pools[i].ready[j];
        const active = selection && [selection.a, selection.b][j] === i;
        return `<span class="${active ? 'picked' : ''}">Order ${esc(job.id)} · ${ready === undefined ? 'Awaiting evaluation' : ready ? 'Feasible' : 'Blocked'}</span>`;
      }).join('')}</div>`).join('')}</div>`;
  }

  const spans = pools.flatMap((pool, i) => scenario.jobs.map((_, job) => {
    const isSelected = selection && [selection.a, selection.b][job] === i;
    const state = isSelected ? 'chosen' : result ? result.pools[i].ready[job] ? 'available' : 'obstructed' : 'waiting';
    const y1 = depotY[i] + 12;
    const y2 = jobY[job] + 13;
    const track = `M185 ${y1} C278 ${y1}, 311 ${y2}, 423 ${y2} S514 ${y2}, 611 ${y2}`;
    return { state, track };
  })).sort((a, b) => Number(a.state === 'chosen') - Number(b.state === 'chosen'));
  const routes = spans.map(({ state, track }) =>
    `<path class="route ${state}" d="${track}"/>${state === 'chosen' ? `<path class="flow" d="${track}"/>` : ''}`).join('');
  return `<svg role="group" aria-label="Supply pools and work orders. Select a node to inspect its routes."
      viewBox="0 0 790 389" preserveAspectRatio="xMidYMid meet">
    <defs><pattern id="lattice" width="34" height="20" patternUnits="userSpaceOnUse"><path d="M0 10 17 0 34 10 17 20Z" fill="none" stroke="#25332e" stroke-width=".65"/></pattern></defs>
    <path d="M15 71H775V357H15Z" fill="url(#lattice)" opacity=".53"/>
    <path d="M25 55H765M25 360H765" stroke="#2c3934" stroke-dasharray="5 8"/>
    <text class="map-caption" x="40" y="38">SUPPLY POOLS</text><text class="map-caption" x="605" y="38">WORK ORDERS</text>
    ${routes}
    ${pools.map((pool, i) => `<g class="map-node" tabindex="0" role="button" data-node="pool-${i}" aria-label="Inspect ${esc(pool.name)}" aria-pressed="false"><title>${esc(pool.name)}</title>
      ${iso(146, depotY[i])}<text class="map-label" x="146" y="${depotY[i]+48}" text-anchor="middle">${esc(short(pool.name))}</text>
      <text class="map-meta" x="146" y="${depotY[i]+62}" text-anchor="middle">${esc(pool.id)}</text></g>`).join('')}
    ${scenario.jobs.map((job, i) => `<g class="map-node" tabindex="0" role="button" data-node="job-${i}" aria-label="Inspect ${esc(job.name)}" aria-pressed="false"><title>${esc(job.name)}</title>
      ${iso(650, jobY[i], true)}<text class="map-label" x="650" y="${jobY[i]+48}" text-anchor="middle">${esc(short(job.name))}</text>
      <text class="map-meta" x="650" y="${jobY[i]+62}" text-anchor="middle">${esc(job.id)} · ${job.demand} unit${job.demand === 1 ? '' : 's'}</text></g>`).join('')}
  </svg>`;
}
