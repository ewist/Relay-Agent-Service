import { Link } from "wouter";
import { Win } from "@/components/bits";

export default function NotFound() {
  return (
    <div className="wrap stack page">
      <Win title="ERROR.404">
        <p className="term-line red big">404 · NO CARRIER</p>
        <p>Nothing transmits on this path.</p>
        <Link href="/" className="link-neon">
          « back to the signal
        </Link>
      </Win>
    </div>
  );
}
