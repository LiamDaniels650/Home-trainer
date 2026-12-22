import { useEffect, useRef } from 'preact/hooks';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { fmtDuration, fmtNum } from './format';
import { trailingMean } from '../core/metrics';

/** `token` : nom de la couleur de la donnée dans le thème (ex. « --speed »). */
interface Props { title: string; x: number[]; y: (number | null)[]; token: string; unit: string; decimals?: number; /** courbe lissée sur n secondes (moyenne et max restent ceux des données brutes) */ smoothS?: number }

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function Chart({ title, x, y, token, unit, decimals = 0, smoothS }: Props) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current) return;
    const color = css(token), ink = css('--ink-3'), line = css('--line');
    const axis = { stroke: ink, grid: { stroke: line, width: 1 }, ticks: { show: false }, font: '12px Barlow, sans-serif' };
    const plot = new uPlot({
      width: el.current.clientWidth, height: 140, legend: { show: false }, cursor: { drag: { x: false, y: false } },
      scales: { x: { time: false } },
      axes: [
        { ...axis, values: (_u, vals) => vals.map((v) => fmtDuration(v)) },
        { ...axis, size: 44 },
      ],
      series: [{}, { stroke: color, width: 2, fill: color + '26', spanGaps: false, points: { show: false } }],
    }, [x, (smoothS && smoothS > 1 ? trailingMean(y, smoothS) : y) as number[]], el.current);
    const onResize = () => plot.setSize({ width: el.current!.clientWidth, height: 140 });
    addEventListener('resize', onResize);
    return () => { removeEventListener('resize', onResize); plot.destroy(); };
  }, [x, y, token, smoothS]);
  const vals = y.filter((v): v is number => v != null);
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  const max = vals.length ? Math.max(...vals) : 0;
  return (
    <div class="card">
      <div class="row" style="align-items:baseline">
        <span class="list-title">{title}</span>
        <span class="small muted">Moyenne <b class="num" style={`color:var(${token})`}>{fmtNum(avg, decimals)}</b> {unit}, max <b class="num">{fmtNum(max, decimals)}</b></span>
      </div>
      <div ref={el} style="margin-top:6px" />
    </div>
  );
}
