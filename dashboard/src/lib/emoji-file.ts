export const MAX_EMOJI_SIZE = 256 * 1024;
const SIDE = 128;

/** Shrinks big images to what Discord takes, null when the file is a GIF and shrinking would stop the animation */
export const fitEmoji = async (file: File) => {
	if (file.size <= MAX_EMOJI_SIZE) return file;
	if (file.type === "image/gif") return null;

	const image = await createImageBitmap(file);
	const scale = Math.min(SIDE / Math.max(image.width, image.height), 1);
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(Math.round(image.width * scale), 1);
	canvas.height = Math.max(Math.round(image.height * scale), 1);
	canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
	image.close();

	const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
	return blob && new File([blob], "emoji.png", { type: "image/png" });
};

/** A valid emoji name out of the file's name */
export const emojiName = (fileName: string) =>
	fileName
		.replace(/\.[^.]*$/, "")
		.replace(/\W+/g, "_")
		.replace(/^_+|_+$/g, "")
		.slice(0, 32);
