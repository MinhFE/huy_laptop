import React, { useRef } from "react";
import { money } from "../lib/format.js";
import { movePriceHandle } from "../lib/catalog.js";

export default function PriceRange({ value, ceiling, onChange }) {
  const track = useRef(null);
  const pointer = useRef(null);
  const drag = (event) => {
    if (!pointer.current) return;
    const bounds = track.current.getBoundingClientRect();
    const proposed = ((event.clientX - bounds.left) / bounds.width) * ceiling;
    // At coincident handles, movement chooses the side that can expand the range.
    if (pointer.current.index === null) {
      if (Math.abs(event.clientX - pointer.current.startX) < 2) return;
      pointer.current.index = event.clientX < pointer.current.startX ? 0 : 1;
    }
    onChange(movePriceHandle(value, pointer.current.index, proposed, ceiling));
  };
  const startDrag = (event, index) => {
    pointer.current = {
      index: value[0] === value[1] ? null : index,
      startX: event.clientX,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    drag(event);
  };
  const keyboard = (event, index) => {
    const moves = {
      ArrowRight: 500000,
      ArrowUp: 500000,
      ArrowLeft: -500000,
      ArrowDown: -500000,
      PageUp: 5000000,
      PageDown: -5000000,
    };
    if (!(event.key in moves) && !["Home", "End"].includes(event.key)) return;
    event.preventDefault();
    onChange(
      movePriceHandle(
        value,
        index,
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? ceiling
            : value[index] + moves[event.key],
        ceiling,
      ),
    );
  };
  return (
    <div className="price-range">
      <output className="range-value">
        {money(value[0])} – {money(value[1])}
      </output>
      <div className="range-control" ref={track}>
        <div className="range-track" />
        <div
          className="range-fill"
          style={{
            left: (value[0] / ceiling) * 100 + "%",
            right: 100 - (value[1] / ceiling) * 100 + "%",
          }}
        />
        {value.map((n, index) => (
          <div
            key={index}
            role="slider"
            tabIndex={0}
            className="range-thumb"
            aria-label={index ? "Giá tối đa" : "Giá tối thiểu"}
            aria-valuemin={index ? value[0] : 0}
            aria-valuemax={index ? ceiling : value[1]}
            aria-valuenow={n}
            aria-valuetext={money(n)}
            style={{ left: (n / ceiling) * 100 + "%" }}
            onKeyDown={(e) => keyboard(e, index)}
            onPointerDown={(e) => startDrag(e, index)}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e);
            }}
            onPointerUp={() => {
              pointer.current = null;
            }}
            onPointerCancel={() => {
              pointer.current = null;
            }}
          >
            <span />
          </div>
        ))}
      </div>
      <div className="range-labels">
        <span>0 tr</span>
        <span>{ceiling / 1000000} tr</span>
      </div>
    </div>
  );
}
