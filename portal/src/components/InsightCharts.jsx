import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const INK = '#1f1e1c';
const SAGE = '#3d5c42';
const CLAY = '#a3492f';
const FAINT = '#6a6761';
const PAPER = '#faf7f3';
const HAIR = 'rgba(31, 30, 28, 0.06)';
const AXIS = 'rgba(31, 30, 28, 0.16)';
const TICK = {
  fill: FAINT,
  fontSize: 12,
  fontFamily: 'Newsreader, "Noto Serif SC", "Songti SC", SimSun, serif',
};
const MIX = ['#3d5c42', '#1f1e1c', '#8a6a4a', '#5e5d59', '#7a6a58', '#9a8b78'];

function ChartTip({ active, payload, label, extra }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="chart-tip">
      {label ? <p className="chart-tip__when">{label}</p> : null}
      {payload.map((item) => (
        <p key={item.dataKey}>
          <span className="chart-tip__swatch" style={{ background: item.color || item.fill }} />
          {item.name} {item.value}
        </p>
      ))}
      {extra ? extra(row) : null}
    </div>
  );
}

function grid() {
  return <CartesianGrid vertical={false} stroke={HAIR} strokeWidth={1} />;
}

export function DenyByAppChart({ rows }) {
  const tall = Math.max(220, rows.length * 52);
  return (
    <div className="insight__plot" style={{ height: tall }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 8, right: 28, left: 0, bottom: 8 }}
          barCategoryGap="28%"
        >
          {grid()}
          <XAxis type="number" hide allowDecimals={false} />
          <YAxis
            type="category"
            dataKey="name"
            width={64}
            tick={TICK}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip cursor={{ fill: 'rgba(31, 30, 28, 0.04)' }} content={<ChartTip />} />
          <Bar dataKey="count" name="被拒" fill={CLAY} radius={[0, 2, 2, 0]} maxBarSize={22}>
            <LabelList dataKey="count" position="right" fill={FAINT} fontSize={12} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LoginTrendChart({ rows }) {
  return (
    <div className="insight__plot insight__plot--wide">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          {grid()}
          <XAxis dataKey="label" tick={TICK} axisLine={{ stroke: AXIS, strokeWidth: 1 }} tickLine={false} />
          <YAxis
            domain={[0, 'dataMax']}
            allowDecimals={false}
            width={28}
            tick={TICK}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ stroke: AXIS, strokeWidth: 1 }}
            content={<ChartTip />}
          />
          <Area
            type="linear"
            dataKey="logins"
            name="登录"
            stroke={INK}
            strokeWidth={1.6}
            fill="rgba(31, 30, 28, 0.08)"
            dot={false}
            activeDot={{ r: 3, fill: CLAY, stroke: PAPER, strokeWidth: 1 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function GrantFlowChart({ rows, byApp = false }) {
  return (
    <div className="insight__plot insight__plot--wide">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="36%">
          {grid()}
          <XAxis
            dataKey={byApp ? 'name' : 'label'}
            tick={TICK}
            axisLine={{ stroke: AXIS, strokeWidth: 1 }}
            tickLine={false}
          />
          <YAxis
            domain={[0, 'dataMax']}
            allowDecimals={false}
            width={28}
            tick={TICK}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip cursor={{ fill: 'rgba(31, 30, 28, 0.04)' }} content={<ChartTip />} />
          <Bar dataKey="grants" name="授予" stackId="flow" fill={SAGE} maxBarSize={28} radius={[0, 0, 0, 0]} />
          <Bar dataKey="revokes" name="收回" stackId="flow" fill={INK} maxBarSize={28} radius={[2, 2, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function MixTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="chart-tip">
      <p className="chart-tip__when">{row.label}</p>
      <p>人数 {row.people}</p>
    </div>
  );
}

export function RosterMixChart({ rows }) {
  return (
    <div className="mix">
      <div className="mix__plot">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={rows}
              dataKey="people"
              nameKey="label"
              innerRadius="58%"
              outerRadius="84%"
              paddingAngle={1.6}
              startAngle={90}
              endAngle={-270}
              stroke={PAPER}
              strokeWidth={2}
            >
              {rows.map((row, index) => (
                <Cell key={row.id} fill={MIX[index % MIX.length]} />
              ))}
            </Pie>
            <Tooltip content={<MixTip />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="mix__legend">
        {rows.map((row, index) => (
          <li key={row.id}>
            <span className="mix__swatch" style={{ background: MIX[index % MIX.length] }} />
            <span className="mix__name">{row.label}</span>
            <span className="mix__n">{row.people}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ChartKey({ items }) {
  return (
    <ul className="chart-key">
      {items.map((item) => (
        <li key={item.name}>
          <span className="mix__swatch" style={{ background: item.color }} />
          {item.name}
        </li>
      ))}
    </ul>
  );
}
