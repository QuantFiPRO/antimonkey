import bpy,json
from pathlib import Path
root=Path(__file__).resolve().parents[1]
bpy.ops.wm.open_mainfile(filepath=str(root.parent/'blender-v1/financial-book-v1-layout.blend'))
result={'blender':bpy.app.version_string,'scene':bpy.context.scene.name,'camera':list(bpy.context.scene.camera.location),'objects':[]}
for o in bpy.context.scene.objects:
 result['objects'].append({'name':o.name,'type':o.type,'position':list(o.location),'materialNames':[s.material.name if s.material else None for s in o.material_slots],'vertices':len(o.data.vertices) if o.type=='MESH' else None,'morphs':len(o.data.shape_keys.key_blocks)-1 if o.type=='MESH' and o.data.shape_keys else 0})
(root/'analysis/v1-model-inspection.json').write_text(json.dumps(result,indent=2)+'\n')
print('V1 inspected read-only:',len(result['objects']),'objects')
