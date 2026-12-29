// Catches a crash inside one page so the rest of the app (top bar, nav) keeps working.
import { Component, type ReactNode } from "react";
import Sky from "./Sky";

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
    const hi = document.documentElement.lang === "hi";
    return (
      <>
      <Sky title={hi ? "यह पेज रुक गया" : "This page stopped working"} />
      <div className="page">
        <p>{hi ? "बाकी ऐप चल रहा है। फिर से कोशिश करें।" : "The rest of the app still works. Try again, or reload if it happens twice."}</p>
        <div className="row">
          <button className="btn" onClick={() => this.setState({ error: null })}>{hi ? "फिर से कोशिश करें" : "Try again"}</button>
          <button className="plain" onClick={() => location.reload()}>{hi ? "पेज दोबारा खोलें" : "Reload the page"}</button>
        </div>
      </div>
      </>
    );
  }
}
