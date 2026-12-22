import { Link } from 'react-router-dom';
import { detailPath, endingSoon, remaining, trialState } from '../lib/trial.js';
import { AppCover, AppIcon } from './AppArt.jsx';

const NOTES = {
  pending: '我们收到申请了',
  ended: '试用已经结束',
};

const LINKS = {
  pending: '看看介绍',
  ended: '申请延长试用',
  closed: '申请试用',
};

export default function TrialCard({ app, isAdmin = false, size = 'small' }) {
  const state = trialState(app, isAdmin);
  const to = detailPath(app);
  const note = state === 'open' ? remaining(app) : NOTES[state];
  return (
    <article className={`tcard tcard--${size} tcard--${state}`}>
      <Link to={to} className="tcard__cover" tabIndex={-1} aria-hidden="true">
        <AppCover app={app} />
      </Link>
      <div className="tcard__body">
        <div className="tcard__title">
          <AppIcon app={app} size={size === 'small' ? 40 : 52} />
          <h3>
            <Link to={to}>{app.name}</Link>
          </h3>
        </div>
        {app.tagline ? <p className="tcard__line">{app.tagline}</p> : null}
        <div className="tcard__foot">
          {state === 'open' ? (
            <a className="btn btn--primary" href={app.path_prefix}>
              开始使用
            </a>
          ) : (
            <Link className="tcard__more" to={to}>
              {LINKS[state]}
            </Link>
          )}
          {note ? (
            <span className={state === 'open' && endingSoon(app) ? 'tcard__note tcard__note--soon' : 'tcard__note'}>
              {note}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}
