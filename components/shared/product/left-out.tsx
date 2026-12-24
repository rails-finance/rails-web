/** What a total leaves out, under it (lib/shared/left-out.ts). */
export const Without = ({ words }: { words: string | null }) =>
  words && (
    <span className="text-[11px] font-normal leading-4 text-rb-500" data-total-unpriced="">
      {words}
    </span>
  );
