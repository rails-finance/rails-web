// Over the timeline of a history too long for the backend to read by place, by
// day or under a filter (rails-ops reference/lifetime-flows-scrubber.md).

export function TimelineTooLong() {
  return (
    <p className="text-sm text-rb-500" data-timeline-too-long="">
      This account has too many events for the filters to cover them all: they cover the events loaded here.
    </p>
  );
}
