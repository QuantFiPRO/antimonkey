import { useEffect, useState } from "react";
import { Modal } from "antd";
import type { AtlasPhoto } from "../../../../../data/atlas/inventory/photos/atlasPhotos";
import { AmButton } from "../../../../ui";

export function AtlasSitePhotos({ photos }: { photos: readonly AtlasPhoto[] }) {
  const [active, setActive] = useState(0);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { setActive(0); setFailed(new Set()); setExpanded(false); }, [photos]);
  const available = photos.filter(photo => !failed.has(photo.src));
  const photo = available[Math.min(active, available.length - 1)];
  if (!photo) return null;
  const fail = () => setFailed(current => new Set([...current, photo.src]));
  return <figure className="atlas-site-photos">
    <AmButton className="atlas-site-photo" onClick={() => setExpanded(true)} aria-label={`Enlarge ${photo.caption}`}>
      <img src={photo.src} alt={photo.caption} loading="lazy" onError={fail}/>
    </AmButton>
    {available.length > 1 && <div className="atlas-photo-thumbnails" aria-label="Site photographs">
      {available.map((item, index) => <AmButton key={item.src} className={active === index ? "active" : ""} aria-label={item.caption} aria-pressed={active === index} onClick={() => setActive(index)}>
        <img src={item.src} alt="" loading="lazy"/>
      </AmButton>)}
    </div>}
    <figcaption><span>{photo.caption}</span>{photo.source ? <a href={photo.source} target="_blank" rel="noopener noreferrer">{photo.credit} ↗</a> : <span>{photo.credit}</span>}</figcaption>
    <Modal open={expanded} onCancel={() => setExpanded(false)} footer={null} title={photo.caption} width="min(1100px, 92vw)">
      <img className="atlas-photo-expanded" src={photo.src} alt={photo.caption}/>
    </Modal>
  </figure>;
}
