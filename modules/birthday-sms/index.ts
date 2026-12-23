import { requireNativeModule } from "expo-modules-core";

type BirthdaySmsNativeModule = {
  scheduleBirthday(id: string, phone: string, message: string, jalaliMonth: number, jalaliDay: number, firstTriggerAt: number): Promise<void>;
  cancelBirthday(id: string): Promise<void>;
  hasSmsPermission(): boolean;
};

export default requireNativeModule<BirthdaySmsNativeModule>("BirthdaySms");
