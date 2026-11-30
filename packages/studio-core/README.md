# Video Studio core

Browser-safe host ports and local optimistic revision operations. Protocol v1
documents and immutable AssetRef values are shared with the renderer. Inject a
StudioHost into the editor; persistence, media and export are separate ports.
Local operations use atomic version checks rather than pretending to be a Team.
