// Catches a crash inside one page so the rest of the app (top bar, nav) keeps working.
import { Component, type ReactNode } from "react";

type Props = { children: ReactNode; resetKey: string };
type State = { error: Error | null };

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  /** Clear the error when the user goes to another page. */
  componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card fadein">
        <div className="eyebrow">Something went wrong</div>
        <h2>This screen hit an error</h2>
        <p className="muted">The rest of the app still works. Reloading usually fixes it.</p>
        <button className="btn gold" onClick={() => location.reload()}>Reload</button>
      </div>
    );
  }
}
