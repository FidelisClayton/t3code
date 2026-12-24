import { useAtomValue } from "@effect/atom-react";
import { assetUrlStateFromResult } from "@t3tools/client-runtime/state/assets";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ImageOff } from "lucide-react";
import { useState } from "react";

import { readPrimaryTarget } from "~/connection/target";
import { type UserImage, userImageUrlsAtom } from "~/state/userImages";

const FRAME = "max-h-40 rounded-lg border border-line";

function Placeholder({ name }: { name: string }) {
  return (
    <span
      className={`${FRAME} inline-flex items-center gap-1.5 bg-surface/70 px-2 py-1 text-xs text-fg-2`}
    >
      <ImageOff aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate">{name}</span>
    </span>
  );
}

function Thumbnail({ url, name }: { url: string; name: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <Placeholder name={name} />;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <img
        src={url}
        alt={name}
        onError={() => setFailed(true)}
        className={`${FRAME} block max-w-full object-contain`}
        loading="lazy"
      />
    </a>
  );
}

/** Thumbnails of the images a user message sent; each opens full size in a new tab. */
export function UserImages({
  environmentId,
  images,
}: {
  environmentId: EnvironmentId;
  images: ReadonlyArray<UserImage>;
}) {
  const withFile = images.filter((image) => image.attachmentId !== null);
  const results = useAtomValue(
    userImageUrlsAtom({
      environmentId,
      resources: withFile.map((image) => ({
        _tag: "attachment",
        attachmentId: image.attachmentId!,
      })),
    }),
  );
  const { httpBaseUrl } = readPrimaryTarget();
  return (
    <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
      {images.map((image, index) => {
        const result = results[withFile.indexOf(image)];
        const state = result && assetUrlStateFromResult(result, httpBaseUrl);
        return state?._tag === "Success" ? (
          // oxlint-disable-next-line react/no-array-index-key -- a message's images are fixed once sent
          <Thumbnail key={index} url={state.url} name={image.name} />
        ) : (
          // oxlint-disable-next-line react/no-array-index-key -- a message's images are fixed once sent
          <Placeholder key={index} name={image.name} />
        );
      })}
    </div>
  );
}
