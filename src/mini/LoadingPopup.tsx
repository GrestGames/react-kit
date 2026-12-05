import {Loading} from "./Loading";
import {Modal} from "./Modal";
import {Panel} from "./Panel";

export function LoadingPopup({title}: { title?: string }) {
    return <Modal band="top" focusTrap={false}>
        <Panel width={160} style={{marginTop: "200px"}}>
            <Loading label={title ?? "Loading..."}/>
        </Panel>
    </Modal>
}
