import EmojiPicker,{EmojiStyle,Theme} from 'emoji-picker-react';
export default function EmojiPickerPanel({isLight,onPick}:{isLight:boolean;onPick:(emoji:string)=>void}){
 return <EmojiPicker emojiStyle={EmojiStyle.NATIVE} theme={isLight?Theme.LIGHT:Theme.DARK} onEmojiClick={data=>onPick(data.emoji)} width="100%" height={350} previewConfig={{showPreview:false}} autoFocusSearch searchPlaceholder="Search emoji"/>;
}
