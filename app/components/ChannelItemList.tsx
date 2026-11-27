import React from "react";
import { StableList } from "./List";

export function ChannelItemList<U>(
  props: React.ComponentProps<typeof StableList<U>>,
) {
  return (
    <StableList
      {...props}
      style={{ ...props.style, display: "grid-lanes" }}
      className={`grid grid-cols-1 gap-4 [reading-flow:grid-rows] sm:min-w-[30ch] xl:grid-cols-2 ${props.className}`}
    />
  );
}
