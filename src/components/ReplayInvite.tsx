import styles from './ReplayInvite.module.css';

/** Sends a reader's tickers to /replay. A plain form, so it works before any script has loaded. */
export function ReplayInvite() {
  return (
    <form action="/replay" className={styles.invite}>
      <div>
        <h2>What would we have told you?</h2>
        <p>Enter the stocks you own. You see every alert of the past year, and what each stock did afterwards, good or bad.</p>
      </div>
      <div className={styles.ask}>
        <label className="visually-hidden" htmlFor="replay-stocks">
          Your tickers
        </label>
        <input
          id="replay-stocks"
          name="stocks"
          className="input-control"
          required
          maxLength={400}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="AAPL, TSLA, NVDA"
        />
        <button type="submit" className="btn btn-primary">
          Show the past year
        </button>
      </div>
    </form>
  );
}
