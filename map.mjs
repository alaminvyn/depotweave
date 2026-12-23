const esc = value => String(value).replace(/[&<>"']/g, part =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[part]);
const short = value => value.length > 24 ? value.slice(0, 23) + '…' : value;

function facility(x, y, kind) {
  const factory = kind === 'factory';
  const supplier = kind === 'supplier';
  const bays = factory ? '' : '<path class="doors" d="M4 4l8-5v15l-8 5zm11-6 8-5V8l-8 5zm11-6 8-5V2l-8 5z"/>';
  const extras = factory ?
    '<path class="roof" d="m-32-23 13-18 10 6 12-18 10 6 12-17 9 7 5 17L0-13Z"/><path class="stack" d="M-27-29v-21l7-4 5 3v20l-7 5zM-6-42v-21l7-4 5 3v21l-7 5z"/><path class="doors" d="m5 2 30-17v6L5 8z"/>' :
    supplier ? '<path class="annex" d="m-48 1 14-9 15 8-15 9zM-48 1v12l14 8V9m0 12 15-9V0"/><path class="windows" d="m-32-12 24 14m-24-8L-8 8"/>' :
      '<path class="ridge" d="m-38-23 38-21 38 21M-25-30l39 22M-12-37l39 22"/><path class="truck" d="m28 21 13-8 14 8-13 8zm0 0v8l14 8v-8m0 8 13-8v-8"/>';
  return `<g transform="translate(${x},${y}) scale(.88)" class="facility ${kind}">
    <path class="shadow" d="m-62 12 62-33 62 33-62 35z"/>
    <path class="base" d="m-57 4 57-32 57 32L0 37zM-57 4v6L0 43l57-33V4"/>
    <path class="lane" d="m-43 6 44 25 43-25M-45 12l43 25 48-27"/>
    <path class="face-left" d="m-38-23 38 22v25L-38 2Z"/>
    <path class="face-right" d="M0-1l38-22V2L0 24Z"/>
    <path class="roof" d="m-38-23 38-22 38 22L0-1Z"/>
    ${bays}${extras}
  </g>`;
}

export function drawMap(scenario, result, selection, fallback, options = {}) {
  const pools = scenario.pools;
  const illustrative = options.illustrative === true;
  const availability = options.availability ?? pools.map(() => true);
  const depotY = pools.length === 1 ? [193] : pools.length === 2 ? [130, 282] : [100, 215, 330];
  const jobY = [151, 284];
  const stateFor = (i, job) => {
    if (!availability[i]) return 'offline';
    if (selection && [selection.a, selection.b][job] === i) return 'chosen';
    return result ? result.pools[i].ready[job] ? 'available' : 'obstructed' : 'waiting';
  };
  if (fallback) {
    const stateText = { offline: 'Unavailable', chosen: 'Selected', available: 'Feasible', obstructed: 'Blocked', waiting: 'Awaiting evaluation' };
    return `<div class="route-table">${pools.map((pool, i) =>
      `<div><strong>${esc(pool.name)}</strong>${scenario.jobs.map((job, j) => {
        const state = stateFor(i, j);
        return `<span class="${state === 'chosen' ? 'picked' : state}">Order ${esc(job.id)} · ${stateText[state]}</span>`;
      }).join('')}</div>`).join('')}</div>`;
  }

  const spans = pools.flatMap((_, i) => scenario.jobs.map((_, job) => ({
    state: stateFor(i, job), from: i, to: job,
    track: `M208 ${depotY[i]+8} C488 ${depotY[i]+8}, 476 ${jobY[job]+14}, 726 ${jobY[job]+14}`
  }))).sort((a, b) => Number(a.state === 'chosen') - Number(b.state === 'chosen'));
  const routes = spans.map(({ state, track, from, to }) =>
    `<path class="route ${state} leg-${from}-${to}" d="${track}"/>${state === 'chosen' ? `<path class="flow" d="${track}"/>` : ''}`).join('');
  const lattice = illustrative ? 'intro-lattice' : 'lattice';
  const node = (kind, i, name) => illustrative ? '' :
    `tabindex="0" role="button" data-node="${kind}-${i}" aria-label="Inspect ${esc(name)}" aria-pressed="false"`;
  return `<svg ${illustrative ? 'aria-hidden="true"' : 'role="group" aria-label="Supply pools and work orders. Select a facility to inspect its routes."'} viewBox="0 0 940 419">
    <defs><pattern id="${lattice}" width="46" height="26" patternUnits="userSpaceOnUse"><path class="gridline" d="M0 13 23 0 46 13 23 26Z" fill="none"/></pattern></defs>
    <path d="M12 51H928V396H12Z" fill="url(#${lattice})"/>
    <path class="map-rule" d="M32 47H908M32 400H908"/>
    <text class="map-caption" x="48" y="33">SUPPLY LOCATIONS</text><text class="map-caption" x="708" y="33">PRODUCTION LINES</text>
    ${routes}
    ${pools.map((pool, i) => `<g class="map-node ${availability[i] ? '' : 'offline'}" ${node('pool', i, pool.name)}><title>${esc(pool.name)}</title>
      ${facility(158, depotY[i], i === 0 ? 'warehouse' : 'supplier')}
      <text class="map-label" x="158" y="${depotY[i]+53}" text-anchor="middle">${esc(short(pool.name))}</text>
      <text class="map-meta" x="158" y="${depotY[i]+68}" text-anchor="middle">${availability[i] ? esc(pool.id) : 'UNAVAILABLE'}</text></g>`).join('')}
    ${scenario.jobs.map((job, i) => `<g class="map-node" ${node('job', i, job.name)}><title>${esc(job.name)}</title>${facility(776, jobY[i], 'factory')}
      <text class="map-label" x="776" y="${jobY[i]+53}" text-anchor="middle">${esc(short(job.name))}</text>
      <text class="map-meta" x="776" y="${jobY[i]+68}" text-anchor="middle">ORDER ${esc(job.id)} · ${job.demand} UNIT${job.demand === 1 ? '' : 'S'}</text></g>`).join('')}
    ${illustrative ? '<g class="intro-part" transform="translate(330 123)"><circle r="19"/><path d="m-6-11 3 3 4-1 1-4 5 2v4l4 3 4-1 1 5-4 2-1 4 2 3-4 3-4-2-4 1-1 4-5-2V9l-4-3-4 1-1-5 4-2 1-4-2-3Z"/><circle r="4"/></g><g class="intro-signal" transform="translate(477 212)"><circle r="32"/><path d="M-13 0h26v17h-26zM-8 0v-8a8 8 0 0 1 16 0v8"/></g><g class="intro-hold" transform="translate(280 123)"><circle r="13"/><path d="M-5-5 5 5M5-5-5 5"/></g>' : ''}
  </svg>`;
}
