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

const INK = '#007aff';
const SAGE = '#34c759';
const CLAY = '#ff3b30';
const FAINT = '#6e6e73';
const PAPER = '#ffffff';
const HAIR = 'rgba(0, 0, 0, 0.06)';
const AXIS = 'rgba(0, 0, 0, 0.14)';
const TICK = {
  fill: FAINT,
  fontSize: 12,
  fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif',
};
const MIX = ['#007aff', '#34c759', '#ff9500', '#af52de', '#5ac8fa', '#5856d6'];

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
            width={72}
            tick={TICK}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip cursor={{ fill: 'rgba(0, 122, 255, 0.04)' }} content={<ChartTip />} />
          <Bar dataKey="count" name="被拒" fill={CLAY} radius={[0, 6, 6, 0]} maxBarSize={20}>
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
            type="monotone"
            dataKey="logins"
            name="登录"
            stroke={INK}
            strokeWidth={2}
            fill="rgba(0, 122, 255, 0.12)"
            dot={false}
            activeDot={{ r: 4, fill: INK, stroke: PAPER, strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SegmentCompareChart({ rows }) {
  const tall = Math.max(220, rows.length * 42);
  return (
    <div className="insight__plot" style={{ height: tall }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 24, left: 0, bottom: 4 }} barGap={3}>
          {grid()}
          <XAxis type="number" hide allowDecimals={false} />
          <YAxis type="category" dataKey="label" width={88} tick={TICK} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: 'rgba(0, 122, 255, 0.04)' }} content={<ChartTip />} />
          <Bar dataKey="people" name="注册人数" fill="rgba(0, 122, 255, 0.35)" radius={[0, 5, 5, 0]} maxBarSize={14} />
          <Bar dataKey="active_testers" name="实际试用" fill={SAGE} radius={[0, 5, 5, 0]} maxBarSize={14}>
            <LabelList dataKey="active_testers" position="right" fill={FAINT} fontSize={11} />
          </Bar>
        </BarChart>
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
          <Tooltip cursor={{ fill: 'rgba(0, 122, 255, 0.04)' }} content={<ChartTip />} />
          <Bar dataKey="grants" name="授予" stackId="flow" fill={SAGE} maxBarSize={28} radius={[0, 0, 0, 0]} />
          <Bar dataKey="revokes" name="收回" stackId="flow" fill={INK} maxBarSize={28} radius={[4, 4, 0, 0]} />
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
      <p>注册人数 {row.people}</p>
      {row.active_testers != null ? <p>实际试用 {row.active_testers}</p> : null}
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
              innerRadius="60%"
              outerRadius="85%"
              paddingAngle={2}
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
