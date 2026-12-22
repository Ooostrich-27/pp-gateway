import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const PAPER = '#fffdf9';
const TICK = { fill: '#6a6761', fontSize: 12 };

export const TREND = [
  { key: 'logins', name: '登录', color: '#a3492f' },
  { key: 'signups', name: '注册', color: '#c9973a' },
  { key: 'first_trials', name: '第一次试用', color: '#4d6a4b' },
];

function Tip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-[10px] bg-card px-3 py-2 text-note shadow-(--float)">
      <p className="text-faint">{label}</p>
      {payload.map((item) => (
        <p key={item.dataKey} className="mt-1 flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: item.stroke }} />
          {item.name}
          <span className="ml-auto pl-4 tabular-nums">{item.value}</span>
        </p>
      ))}
    </div>
  );
}

export function TrendChart({ rows }) {
  return (
    <div className="h-62">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="rgba(31, 30, 28, 0.07)" />
          <XAxis dataKey="label" tick={TICK} axisLine={false} tickLine={false} tickMargin={8} minTickGap={16} />
          <YAxis domain={[0, 'dataMax']} allowDecimals={false} width={28} tick={TICK} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ stroke: 'rgba(31, 30, 28, 0.18)' }} content={<Tip />} />
          {TREND.map((line) => (
            <Area
              key={line.key}
              type="monotone"
              dataKey={line.key}
              name={line.name}
              stroke={line.color}
              strokeWidth={2}
              fill={line.color}
              fillOpacity={0.07}
              dot={false}
              activeDot={{ r: 4, fill: line.color, stroke: PAPER, strokeWidth: 2 }}
              isAnimationActive={false}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
