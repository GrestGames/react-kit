import {AnyInputElement, isWithProp, useInputData} from "./StandardFormElementProps";
import {Checkbox} from "./Checkbox01";

import {ValueType} from "./Select";

export type CheckboxGroupProps = AnyInputElement<string[]> & {
    options: ValueType<string>[]
}

export function CheckboxGroup(props: CheckboxGroupProps) {
    const data = useInputData<string[]>(props);

    const initialCheckedKeys: Set<any> = new Set();
    if (isWithProp(props)) {
        const originalValues = props.prop.getInitialValue()
        for (let i = 0; i < originalValues?.length; i++) {
            initialCheckedKeys.add(originalValues[i])
        }
    }
    // Each option is the checkbox's own label, stretched over the row: the whole row shows the pointer and toggles.
    return <div className="cbGroup">
        {props.options.map((item, index) => {
            const checked = Boolean(data.value?.indexOf(item.id) >= 0);
            const thisChanged = data.isChanged && (!checked && initialCheckedKeys.has(item.id) || checked && !initialCheckedKeys.has(item.id));
            return <div key={index} className={"cbGroupItem" + (data.validationError ? " errorForArea" : "")}>
                <Checkbox
                    id={"box-" + data.name + "-" + item.id}
                    value={checked}
                    disabled={props.readOnly || data.readOnly}
                    isChanged={thisChanged}
                    afterText={item.name}
                    onChange={() => {
                        const copy = [...(data.value || [])]
                        const index = copy.indexOf(item.id);
                        if (!checked && index === -1) {
                            copy.push(item.id);
                        } else if (checked && index !== -1) {
                            copy.splice(index, 1);
                        }
                        data.onChange(copy)
                    }}
                />
            </div>
        })}
        {data.validationError ? <div className="validationErrorMsg">{data.validationError.msg}</div> : ""}
    </div>
}
